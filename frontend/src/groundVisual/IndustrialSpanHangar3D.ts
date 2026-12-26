import * as THREE from 'three';

// Reusable *architecture* prefab, not another grid cell decoration.
// A run represents consecutive, verified blocked cells supplied by the caller.
// It never owns collision, fog, picking, mission data or renderer lifecycle.
export type IndustrialSpanRun={
  readonly start:number;
  readonly end:number;
  readonly row:number;
};

// Camera-facing frontage never exceeds this height (world units): a curb.
export const CUTAWAY_MAX_HEIGHT=.18;

export function addIndustrialSpanHangars(
  scene:THREE.Scene,
  runs:ReadonlyArray<IndustrialSpanRun>,
){
  const root=new THREE.Group();
  root.name='modular-industrial-span-hangars';
  const boxGeometry=new THREE.BoxGeometry(1,1,1);
  // Small original repeatable metal-weathering texture; no external or copied art.
  // One shared atlas and geometry serve every span, with bounded GPU cleanup.
  const pixels=new Uint8Array(64*64*4);
  let seed=0x4b470123;
  for(let y=0;y<64;y++)for(let x=0;x<64;x++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const grain=(seed>>>26)-32;
    const wear=((x+y*3)%17===0?9:0);
    const value=Math.max(175,Math.min(251,223+grain+wear));
    const index=(y*64+x)*4;
    pixels[index]=value;
    pixels[index+1]=Math.min(255,value+3);
    pixels[index+2]=Math.min(255,value+1);
    pixels[index+3]=255;
  }
  const weather=new THREE.DataTexture(pixels,64,64,THREE.RGBAFormat);
  weather.colorSpace=THREE.SRGBColorSpace;
  weather.magFilter=THREE.LinearFilter;
  weather.minFilter=THREE.LinearFilter;
  weather.wrapS=THREE.RepeatWrapping;
  weather.wrapT=THREE.RepeatWrapping;
  weather.repeat.set(3,1);
  weather.needsUpdate=true;
  const material={
    foundation:new THREE.MeshStandardMaterial({color:0x526662,metalness:.31,roughness:.87}),
    shell:new THREE.MeshStandardMaterial({
      color:0x89968a,map:weather,metalness:.32,roughness:.84,
      emissive:0x102329,emissiveIntensity:.1,
    }),
    roof:new THREE.MeshStandardMaterial({
      color:0x59736f,map:weather,metalness:.45,roughness:.78,
    }),
    support:new THREE.MeshStandardMaterial({color:0x456269,metalness:.48,roughness:.74}),
    recess:new THREE.MeshStandardMaterial({color:0x3b5a60,metalness:.24,roughness:.88,
      emissive:0x19343a,emissiveIntensity:.14}),
    shutter:new THREE.MeshStandardMaterial({color:0x758e87,metalness:.34,roughness:.81}),
    glass:new THREE.MeshStandardMaterial({
      color:0x4b8990,emissive:0x18545e,emissiveIntensity:1.1,
      metalness:.24,roughness:.44,
    }),
    accent:new THREE.MeshStandardMaterial({
      color:0xc3a271,metalness:.58,roughness:.51,
    }),
    lamp:new THREE.MeshStandardMaterial({
      color:0xffd49c,emissive:0xf1ac62,emissiveIntensity:2.25,
      metalness:.08,roughness:.4,
    }),
  };
  const place=(group:THREE.Group,name:string,
    x:number,y:number,z:number,w:number,h:number,d:number,
    mat:THREE.Material,shadow=true)=>{
    const mesh=new THREE.Mesh(boxGeometry,mat);
    mesh.name=name;
    mesh.position.set(x,y,z);
    mesh.scale.set(w,h,d);
    mesh.castShadow=shadow;
    mesh.receiveShadow=true;
    group.add(mesh);
    return mesh;
  };

  for(const run of runs){
    if(!Number.isInteger(run.start)||!Number.isInteger(run.end)||
      !Number.isInteger(run.row)||run.end<run.start||run.end-run.start>17)continue;
    const count=run.end-run.start+1;
    const center=(run.start+run.end)/2;
    const width=count-.035;
    const group=new THREE.Group();
    group.name='industrial-hangar-'+run.start+'-'+run.end+'-'+run.row;
    // Isometric CUTAWAY: this run sits on the camera-facing blocked row in
    // front of walkable floor. A full-height building here hid the floor
    // behind it, so the plaza read as its roof (officers "walking on a
    // building"). It is a knee-high industrial parapet instead: it still
    // reads as solid blocked ground, but never rises over the playable cells.
    // Everything stays between row +/- .48 and below CUTAWAY_MAX_HEIGHT.
    place(group,'shared-plinth',center,.06,run.row,width,.12,.94,
      material.foundation);
    place(group,'parapet-cap',center,.145,run.row,width,.05,.9,
      material.roof);
    place(group,'parapet-front-rail',center,.13,run.row+.455,
      width-.04,.02,.03,material.accent,false);
    for(let x=run.start;x<=run.end;x++){
      // Warm marker lights set into the curb face: the same industrial
      // frontage, read at ground level instead of as a facade.
      place(group,'bay-panel-'+x,x,.07,run.row+.475,.5,.05,.014,
        x===run.start||x===run.end?material.shutter:material.glass,false);
      place(group,'bay-light-'+x,x,.11,run.row+.488,.18,.02,.016,
        material.lamp,false);
    }
    root.add(group);
  }
  root.userData.buildingCount=root.children.length;
  scene.add(root);
  return ()=>{
    scene.remove(root);
    boxGeometry.dispose();
    weather.dispose();
    Object.values(material).forEach(item=>item.dispose());
  };
}
