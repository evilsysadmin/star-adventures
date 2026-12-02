import {expect,test} from '@playwright/test';
import * as THREE from 'three';
import {addIndustrialSpanHangars,CUTAWAY_MAX_HEIGHT} from '../src/groundVisual/IndustrialSpanHangar3D';
import {applyFrontageCutaway,isFrontageSlot} from '../src/groundVisual/frontageCutaway';

// Miniature world: row 6 walkable behind the row-7 wall, column 1 behind x=0.
const world={width:9,height:9,walls:[3,4,5,6,7].map(x=>({x,y:7})).concat([3,4,5].map(y=>({x:0,y})),[0,1,2,3,4,5,6,7,8].map(x=>({x,y:2}))),objects:[]};

test('a connected front parapet stays inside its blocked 5-cell footprint and knee-high',()=>{
 const scene=new THREE.Scene();
 const dispose=addIndustrialSpanHangars(scene,[{start:3,end:7,row:7}]);
 const group=scene.getObjectByName('industrial-hangar-3-7-7') as THREE.Group;
 expect(group).toBeTruthy();
 const bounds=new THREE.Box3().setFromObject(group);
 // Beyond these limits art could cover a live tile or intercept squad art.
 expect(bounds.min.x).toBeGreaterThanOrEqual(2.5);
 expect(bounds.max.x).toBeLessThanOrEqual(7.5);
 expect(bounds.min.z).toBeGreaterThanOrEqual(6.5);
 expect(bounds.max.z).toBeLessThanOrEqual(7.5);
 expect(bounds.min.y).toBeGreaterThanOrEqual(-.001);
 // Cutaway: the camera-facing run stays knee-high, so it can never hide
 // the walkable floor behind it or make that floor read as its roof.
 expect(bounds.max.y).toBeLessThanOrEqual(CUTAWAY_MAX_HEIGHT);
 const names=group.children.map(child=>child.name);
 expect(names.filter(name=>name.startsWith('roof-pitch-'))).toHaveLength(0);
 expect(names.filter(name=>name.startsWith('bay-panel-'))).toHaveLength(5);
 expect(names).toContain('shared-plinth');
 expect(names).toContain('parapet-cap');
 dispose();
 expect(scene.children).toHaveLength(0);
});

test('separate valid spans never connect across unknown cells, invalid spans fail closed',()=>{
 const scene=new THREE.Scene();
 const dispose=addIndustrialSpanHangars(scene,[
  {start:3,end:4,row:7},
  {start:6,end:7,row:7},
  {start:8,end:5,row:7},
  {start:2.2,end:4,row:7},
  {start:0,end:30,row:7},
 ]);
 const root=scene.getObjectByName('modular-industrial-span-hangars') as THREE.Group;
 expect(root.children).toHaveLength(2);
 const left=new THREE.Box3().setFromObject(root.children[0]);
 const right=new THREE.Box3().setFromObject(root.children[1]);
 expect(left.max.x).toBeLessThan(4.5);
 expect(right.min.x).toBeGreaterThan(5.5);
 expect(root.userData.buildingCount).toBe(2);
 dispose();
 expect(scene.getObjectByName('modular-industrial-span-hangars')).toBeUndefined();
});

test('authored shells on the camera-facing south row are cut down to parapet height',()=>{
 const south={footprint:[[3,7],[4,7],[5,7],[6,7],[7,7]] as [number,number][]};
 const west={footprint:[[0,3],[0,4],[0,5]] as [number,number][]};
 expect(isFrontageSlot(world,south)).toBe(true);
 expect(isFrontageSlot(world,west)).toBe(false);
 const model=new THREE.Group();
 const mesh=new THREE.Mesh(new THREE.BoxGeometry(5,1.6,.9));
 mesh.position.set(0,.8,0);model.add(mesh);model.position.set(5,0,7);model.updateMatrixWorld(true);
 expect(applyFrontageCutaway(world,south,model)).toBe(true);
 const bounds=new THREE.Box3().setFromObject(model);
 expect(bounds.min.y).toBeCloseTo(0,5);
 expect(bounds.max.y).toBeLessThanOrEqual(CUTAWAY_MAX_HEIGHT+1e-6);
 expect(bounds.min.x).toBeCloseTo(2.5,5);expect(bounds.max.x).toBeCloseTo(7.5,5);
 // A shell with nothing walkable behind it keeps its authored height.
 const tall=new THREE.Group();tall.add(new THREE.Mesh(new THREE.BoxGeometry(1,2,3)));tall.updateMatrixWorld(true);
 expect(applyFrontageCutaway(world,west,tall)).toBe(false);
});
