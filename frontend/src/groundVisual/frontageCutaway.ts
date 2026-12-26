import * as THREE from 'three';
import {CUTAWAY_MAX_HEIGHT} from './IndustrialSpanHangar3D';

// Isometric cutaway: a shell on a blocked row with walkable floor directly
// behind it (north, y-1) faces the camera and would hide that floor, making
// the crew appear to walk on its roof. Such shells are scaled down in
// height to a knee-high parapet, keeping their base and their footprint.
type Cell={x:number;y:number};
export type CutawayWorld={width:number;height:number;walls:Cell[];objects:Cell[]};
type Footprint={footprint:ReadonlyArray<readonly [number,number]>};

export function isFrontageSlot(world:CutawayWorld,slot:Footprint){
  const blocked=new Set([...world.walls,...world.objects].map(c=>c.x+','+c.y));
  const walkable=(x:number,y:number)=>x>=0&&y>=0&&x<world.width&&y<world.height&&!blocked.has(x+','+y);
  return slot.footprint.some(([x,y])=>walkable(x,y-1));
}

export function applyFrontageCutaway(world:CutawayWorld,slot:Footprint,model:THREE.Object3D){
  if(!isFrontageSlot(world,slot))return false;
  model.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(model);
  const height=bounds.max.y-bounds.min.y;
  if(!(height>CUTAWAY_MAX_HEIGHT))return false;
  const factor=CUTAWAY_MAX_HEIGHT/height;
  model.scale.y*=factor;
  model.position.y=bounds.min.y-(bounds.min.y-model.position.y)*factor;
  model.updateMatrixWorld(true);
  return true;
}
