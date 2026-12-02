import {createHash} from 'node:crypto';

// Shared by the K-47 authored-art browser specs.
export function testGLB(){
  // A complete valid glTF 2.0 GLB with one indexed triangle, embedded BIN,
  // no images, no external resources and no compression dependencies.
  const positions=[-.20,0,-.20, .20,0,-.20, 0,.30,.20];
  const bin=Buffer.alloc(44);
  positions.forEach((value,i)=>bin.writeFloatLE(value,i*4));
  [0,1,2].forEach((value,i)=>bin.writeUInt16LE(value,36+i*2));
  const json={
    asset:{version:'2.0',generator:'ShadowOps E2E authored art fixture'},
    buffers:[{byteLength:44}],
    bufferViews:[
      {buffer:0,byteOffset:0,byteLength:36,target:34962},
      {buffer:0,byteOffset:36,byteLength:6,target:34963},
    ],
    accessors:[
      {bufferView:0,componentType:5126,count:3,type:'VEC3',
        min:[-.2,0,-.2],max:[.2,.3,.2]},
      {bufferView:1,componentType:5123,count:3,type:'SCALAR',min:[0],max:[2]},
    ],
    meshes:[{name:'K47-Test-Triangle',primitives:[
      {attributes:{POSITION:0},indices:1}]}],
    nodes:[{mesh:0}],scenes:[{nodes:[0]}],scene:0,
  };
  const raw=Buffer.from(JSON.stringify(json));
  const jsonPadded=Buffer.alloc(Math.ceil(raw.length/4)*4,32);
  raw.copy(jsonPadded);
  const length=12+8+jsonPadded.length+8+bin.length;
  const glb=Buffer.alloc(length);
  glb.writeUInt32LE(0x46546c67,0);glb.writeUInt32LE(2,4);
  glb.writeUInt32LE(length,8);
  glb.writeUInt32LE(jsonPadded.length,12);
  glb.writeUInt32LE(0x4e4f534a,16);
  jsonPadded.copy(glb,20);
  const offset=20+jsonPadded.length;
  glb.writeUInt32LE(bin.length,offset);
  glb.writeUInt32LE(0x004e4942,offset+4);
  bin.copy(glb,offset+8);
  return glb;
}
export function publishedManifest(body:Buffer){
  const sha256=createHash('sha256').update(body).digest('hex');
  const url='https://pub-0e83bbe83562412182441ed82173d704.r2.dev/environment/south-industrial-shell-'+sha256.slice(0,16)+'.glb';
  const slot={
    id:'south-industrial-shell',
    footprint:[[3,7],[4,7],[5,7],[6,7],[7,7]],
    anchor:[5,0,7],
    status:'published',
    asset:{
      url,sha256,bytes:body.length,license:'original',
      source:'Original Playwright tiny embedded GLB verification model',
    },
  };
  return {manifest:{schemaVersion:1,scene:'meridian.surface',slots:[slot]},
    url,sha256};
}
