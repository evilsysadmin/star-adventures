import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import world from '../../../content/scenes/meridian.json';
import artManifest from '../../../content/scenes/k47-environment-art.json';
import {applyFrontageCutaway} from '../groundVisual/frontageCutaway';
import {
  eligibleAuthoredSlots,validateAuthoredSlots,verifyPublishedGLBBytes,assertModelWithinFootprint,
  type ArtManifest,type ArtSlot,
} from '../k47EnvironmentAssets';

// This is a real, optional authored asset loader, NOT a new gameplay renderer.
// R2 publishes immutable, SHA-256-proven, self-contained glTF .glb models.
// No asset is rendered if its actual blocked footprint is still in the fog,
// its bytes are incorrect, or its geometry would leak into walkable terrain.
// The existing SVG and PBR floor remain available during failures.
export type K47ArtResult={
  loadedIds:string[];
  failedIds:string[];
  dispose:()=>void;
};
const runtimeManifest=artManifest as unknown as ArtManifest;
const runtimeWorld=world.scenes.surface;
const loader=new GLTFLoader();

function disposeGroup(group:THREE.Object3D){
  const materials=new Set<THREE.Material>();
  const geometries=new Set<THREE.BufferGeometry>();
  const textures=new Set<THREE.Texture>();
  group.traverse(node=>{
    if(!(node instanceof THREE.Mesh))return;
    geometries.add(node.geometry);
    const entries=Array.isArray(node.material)?node.material:[node.material];
    for(const material of entries)if(material)materials.add(material);
  });
  for(const material of materials)
    for(const candidate of Object.values(material as unknown as Record<string,unknown>))
      if(candidate instanceof THREE.Texture)textures.add(candidate);
  for(const material of materials)material.dispose();
  for(const geometry of geometries)geometry.dispose();
  for(const texture of textures)texture.dispose();
}
function parseGLB(data:ArrayBuffer){
  return new Promise<THREE.Object3D>((resolve,reject)=>{
    loader.parse(data,'',gltf=>resolve(gltf.scene),reject);
  });
}
async function fetchVerifiedGLB(slot:ArtSlot,signal:AbortSignal){
  const asset=slot.asset;
  if(!asset)throw new Error('Unpublished art has no GLB');
  const response=await fetch(asset.url,{mode:'cors',cache:'force-cache',signal});
  if(!response.ok||response.type==='opaque')throw new Error('K47 art CDN returned an error');
  const bytes=await response.arrayBuffer();
  await verifyPublishedGLBBytes(slot,bytes);
  if(signal.aborted)throw new DOMException('Art load aborted','AbortError');
  const model=await parseGLB(bytes);
  if(signal.aborted){
    disposeGroup(model);
    throw new DOMException('Art load aborted','AbortError');
  }
  model.position.set(...slot.anchor);
  model.updateMatrixWorld(true);
  try{
    const bounds=new THREE.Box3().setFromObject(model);
    if(bounds.isEmpty())throw new Error('K47 art has no geometry');
    assertModelWithinFootprint(slot,bounds);
  }catch(error){
    disposeGroup(model);throw error;
  }
  applyFrontageCutaway(runtimeWorld,slot,model);
  model.name='K47-authored-'+slot.id;
  model.traverse(node=>{
    if(node instanceof THREE.Mesh){
      node.castShadow=true;node.receiveShadow=true;
    }
  });
  return model;
}

export async function addK47AuthoredEnvironment(
  scene:THREE.Scene,
  explored:ReadonlySet<string>,
  signal:AbortSignal,
  manifest:ArtManifest=runtimeManifest,
):Promise<K47ArtResult>{
  const slots=eligibleAuthoredSlots(manifest,runtimeWorld,explored);
  const models:THREE.Object3D[]=[];
  const failedIds:string[]=[];
  for(const slot of slots){
    if(signal.aborted)break;
    try{
      const model=await fetchVerifiedGLB(slot,signal);
      if(signal.aborted){
        disposeGroup(model);break;
      }
      scene.add(model);models.push(model);
    }catch{
      if(signal.aborted)break;
      // A missing CDN object or invalid model MUST NOT hide working SVG or
      // alter fog/movement. No partially parsed geometry enters the scene.
      failedIds.push(slot.id);
    }
  }
  return {
    loadedIds:models.map(model=>model.name.slice('K47-authored-'.length)),
    failedIds,
    dispose(){
      for(const model of models){scene.remove(model);disposeGroup(model);}
    },
  };
}
// Development-only: let artists inspect a candidate against the REAL landing
// scene before promoting an immutable GLB to R2. The normal published bundle
// never reads window overrides; a malformed preview never breaks gameplay.
// The same strict manifest, origin, footprint and SHA gates still apply.
export function k47ArtManifestForRendering():ArtManifest{
  if(!import.meta.env.DEV||typeof window==='undefined')return runtimeManifest;
  const candidate=(window as typeof window & {
    __k47ArtPreviewManifest?:ArtManifest
  }).__k47ArtPreviewManifest;
  if(!candidate)return runtimeManifest;
  try{
    validateAuthoredSlots(candidate,runtimeWorld);
    return candidate;
  }catch{return runtimeManifest;}
}
export function eligiblePublishedK47ArtIds(
  explored:ReadonlySet<string>,manifest:ArtManifest=runtimeManifest,
){
  return eligibleAuthoredSlots(manifest,runtimeWorld,explored).map(x=>x.id);
}
export const K47_AUTHORED_SLOT_COUNT=runtimeManifest.slots.length;
export const K47_PUBLISHED_SLOT_COUNT=runtimeManifest.slots.filter(x=>x.status==='published').length;
