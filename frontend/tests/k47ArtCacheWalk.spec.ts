import {expect,test} from '@playwright/test';
import {stepMiraAside} from './fixtures/browserStartProfiles';
import {testGLB,publishedManifest} from './fixtures/k47TestGlb';

// Walking rebuilds the 3D court scene as walls come into view. A verified
// authored GLB must be fetched/parsed once per landing and stay on screen
// through every later rebuild: never re-downloaded, never back to «loading».
test.use({storageState:{cookies:[],origins:[]}});

type Mark={t:number;state:string;ready:string;builds:number};

test('authored art is loaded once and survives walk-driven court rebuilds',async({page})=>{
 test.setTimeout(150_000);
 await page.setViewportSize({width:1280,height:850});
 const body=testGLB(),{manifest,url}=publishedManifest(body);
 await page.addInitScript(value=>{
  (window as typeof window & {__k47ArtPreviewManifest?:unknown}).__k47ArtPreviewManifest=value;
 },manifest);
 const requestTimes:number[]=[];
 await page.route(url,route=>{
  requestTimes.push(Date.now());
  return route.fulfill({status:200,contentType:'model/gltf-binary',
    headers:{'access-control-allow-origin':'*','cache-control':'no-store'},body});
 });
 await page.goto('/');
 await page.getByTestId('captain-transport').click({timeout:25_000});
 await page.getByTestId('transport-confirm').click();
 const board=page.getByTestId('ground-squad-board');
 const court=page.getByTestId('ground-landing-court-3d');
 await expect(court).toHaveAttribute('data-renderer-state','ready',{timeout:20_000});
 // Record every art state / scene build the court shows from landing on.
 await court.evaluate(node=>{
  const w=window as unknown as {__marks:Mark[]};w.__marks=[];
  const sample=()=>w.__marks.push({t:Date.now(),
    state:node.getAttribute('data-authored-art-state')??'',
    ready:node.getAttribute('data-authored-art-ready')??'',
    builds:Number(node.getAttribute('data-scene-builds'))});
  sample();
  new MutationObserver(sample)
   .observe(node,{attributes:true,attributeFilter:
     ['data-authored-art-state','data-authored-art-ready','data-scene-builds']});
 });
 // Real exploration: the south shell's front, then along and back.
 const venn=page.getByTestId('ground-unit-venn');
 await stepMiraAside(page);
 // Back north to 5,3: Mira, stepped aside to 6,5, stands in front of 5,4.
 for(const [x,y] of [[5,6],[6,6],[7,6],[3,6],[5,3]]){
  await board.locator('[data-cell-id="'+x+','+y+'"]').click({button:'right'});
  await expect(venn).toHaveAttribute('data-grid-x',String(x),{timeout:30_000});
  await expect(venn).toHaveAttribute('data-grid-y',String(y),{timeout:30_000});
  await expect(venn).toHaveAttribute('data-walk-phase','idle',{timeout:20_000});
  // As soon as this route discovers the full authored footprint, finish
  // loading it before issuing more moves. A slow GLB parse must not move
  // the readiness baseline past all the real scene rebuilds in this test.
  if(await court.getAttribute('data-authored-art-state')==='loading'){
   await expect(court).toHaveAttribute('data-authored-art-state','ready',{timeout:20_000});
   await expect(court).toHaveAttribute('data-authored-art-ready','south-industrial-shell');
  }
 }
 await page.waitForTimeout(800);
 const marks=await page.evaluate(()=>(window as unknown as {__marks:Mark[]}).__marks);
 const first=marks.findIndex(m=>m.state==='ready'&&m.ready==='south-industrial-shell');
 expect(first,'art became ready').toBeGreaterThanOrEqual(0);
 const later=marks.slice(first);
 // The walk genuinely rebuilt the court AFTER the art was ready...
 expect(Math.max(...later.map(m=>m.builds))).toBeGreaterThan(marks[first].builds);
 // ...the art never left the screen...
 for(const m of later)expect(m.state+'|'+m.ready).toBe('ready|south-industrial-shell');
 // ...and was never downloaded again.
 expect(requestTimes.filter(t=>t>marks[first].t)).toEqual([]);
});
