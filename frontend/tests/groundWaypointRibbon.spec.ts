import {expect,test,type Page} from '@playwright/test';
import {waitForAegisRound} from './fixtures/browserStartProfiles';
import {waypointRibbonShift} from '../src/groundWaypointRibbon';
import {groundObjectiveEdge} from '../src/groundObjectiveEdge';

test('a near-edge waypoint moves its panel inside the camera while the anchor stays fixed',()=>{
 const frame={left:280,width:260};
 const shift=waypointRibbonShift(520,0,70,frame);
 expect(shift).not.toBeNull();
 expect(shift!).toBeLessThan(0);
 const center=520+shift!;
 const half=70*.78/2;
 expect(center-half).toBeGreaterThanOrEqual(frame.left+8);
 expect(center+half).toBeLessThanOrEqual(frame.left+frame.width-8);
 // A different station with a pre-existing art-directed offset is clamped
 // using that same offset; the world station never changes coordinates.
 const offset=waypointRibbonShift(520,76,68,frame);
 expect(offset).toBeLessThan(0);
 expect(520+76+offset!+68*.78/2).toBeLessThanOrEqual(532);
});

test('onscreen stations remain anchored and offscreen/invalid pins stay offscreen',()=>{
 const frame={left:300,width:250};
 expect(waypointRibbonShift(420,0,65,frame)).toBe(0);
 expect(waypointRibbonShift(290,0,65,frame)).toBeNull();
 expect(waypointRibbonShift(551,0,65,frame)).toBeNull();
 expect(waypointRibbonShift(539,0,65,{left:280,width:260})).toBeNull();
 expect(waypointRibbonShift(420,0,600,frame)).toBeNull();
 expect(waypointRibbonShift(420,0,65,{left:0,width:0})).toBeNull();
 expect(waypointRibbonShift(NaN,0,65,frame)).toBeNull();
 expect(waypointRibbonShift(420,0,65,frame,0)).toBeNull();
});

test.use({storageState:{cookies:[],origins:[]}});
async function land(page:Page){
 await page.goto('/');
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25000});
 await page.getByTestId('captain-transport').click();
 await page.getByTestId('transport-confirm').click();
 await expect(page.getByTestId('ground-squad-board')).toBeVisible();
}

for(const width of [360,390,430]){
 test('focused mobile objective ribbons stay inside real camera '+width,async({page})=>{
  test.setTimeout(100_000);
  await page.setViewportSize({width,height:850});
  await land(page);
  const board=page.getByTestId('ground-squad-board');
  await expect(page.getByTestId('ground-camera-toggle')).toHaveAttribute('aria-pressed','true');
  const observed=await board.evaluate(svg=>{
   const frame=svg.getBoundingClientRect();
   return [...svg.querySelectorAll('[data-testid^="ground-waypoint-label-"]')]
     .filter(n=>getComputedStyle(n).visibility==='visible')
     .map(n=>{
       const r=n.getBoundingClientRect();
       return {id:n.getAttribute('data-testid'),left:r.left-frame.left,
         right:r.right-frame.left,width:frame.width,
         shift:n.getAttribute('data-ribbon-shift'),
         passive:getComputedStyle(n).pointerEvents==='none'};
     });
  });
  // Capture *before* any assertion: failure at a narrow edge still leaves
  // the visual evidence needed to fix geometry instead of guessing.
  await page.screenshot({path:'test-results/away-camera-ribbons-'+width+'.png'});
  expect(observed.length).toBeGreaterThan(0);
  for(const label of observed){
   expect(label.passive,label.id).toBe(true);
   expect(label.left,label.id+' left').toBeGreaterThanOrEqual(-1);
   expect(label.right,label.id+' right').toBeLessThanOrEqual(label.width+1);
  }
  await expect(board.locator('polygon[data-cell-id]')).toHaveCount(216);
  await page.getByTestId('ground-camera-toggle').click();
  if(width<=520)await page.getByTestId('ground-map-sector').selectOption('all');
  await expect(board).toHaveAttribute('viewBox','-72 0 1280 640');
  await expect(page.getByTestId('ground-waypoint-label-probe'))
    .toHaveAttribute('transform','translate(76 -45) scale(.78)');
  // Full-map view uses original art positions; no HUD pinning to viewport.
  await expect(page.getByTestId('ground-waypoint-label-perimeter-uplink'))
    .toHaveAttribute('data-ribbon-shift','0.00');
  await page.reload();
  await expect(page.getByTestId('ground-camera-toggle')).toHaveAttribute('aria-pressed','true');
  await expect(board.locator('[data-cell-id]')).toHaveCount(216);
 });
}

test('offscreen objective cue points toward the actual target and disappears inside frame',()=>{
 const frame={left:300,top:100,width:300,height:500},viewport={width:390,height:650};
 expect(groundObjectiveEdge({x:450,y:350},frame,viewport)).toBeNull();
 expect(groundObjectiveEdge({x:600,y:600},frame,viewport)).toBeNull();
 for(const target of [{x:100,y:350},{x:900,y:350},{x:450,y:20},{x:450,y:900},{x:900,y:900}]){
  const cue=groundObjectiveEdge(target,frame,viewport)!;
  expect(cue).not.toBeNull();
  expect(cue.x-45*cue.scale).toBeGreaterThanOrEqual(frame.left);
  expect(cue.x+45*cue.scale).toBeLessThanOrEqual(frame.left+frame.width);
  expect(cue.y-19*cue.scale).toBeGreaterThanOrEqual(frame.top);
  expect(cue.y+19*cue.scale).toBeLessThanOrEqual(frame.top+frame.height);
  const a=cue.angle*Math.PI/180;
  const dx=target.x-cue.x,dy=target.y-cue.y;
  expect(Math.abs(Math.cos(a)*dy-Math.sin(a)*dx)).toBeLessThan(.00001);
  expect(Math.cos(a)*dx+Math.sin(a)*dy).toBeGreaterThan(0);
 }
 expect(groundObjectiveEdge({x:900,y:350},frame,{width:0,height:650})).toBeNull();
 expect(groundObjectiveEdge({x:NaN,y:350},frame,viewport)).toBeNull();
 expect(groundObjectiveEdge({x:900,y:350},frame,{width:60,height:60})).toBeNull();
});

test('discovered offscreen extraction cue is visible and full map removes it without moving crew',async({page})=>{
 test.setTimeout(150_000);
 await page.setViewportSize({width:390,height:844});
 await land(page);
 const board=page.getByTestId('ground-squad-board');
 // Use the accepted two-tap order path, not injected camera or fog state.
 async function move(officer:string,x:number,y:number){
  const selection=page.getByTestId('ground-select-'+officer);
  await selection.click();
  await expect(selection).toHaveAttribute('aria-pressed','true');
  await page.waitForTimeout(300);
  const cell=board.locator('polygon[data-cell-id="'+x+','+y+'"]');
  await cell.click({force:true});
  await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview-mode','planned');
  await cell.click({force:true});
  const unit=page.getByTestId('ground-unit-'+officer);
  await expect(unit).toHaveAttribute('data-grid-x',String(x),{timeout:20_000});
  await expect(unit).toHaveAttribute('data-grid-y',String(y));
  await expect(unit).toHaveAttribute('data-walk-phase','idle',{timeout:20_000});
 }
 await move('mira',6,5);
 await page.getByTestId('ground-assist-civilians').click();
 await expect(page.getByTestId('mission-phase')).toHaveText('RESCATE CONFIRMADO');
 await expect(page.getByTestId('ground-active-objective')).toHaveAttribute('data-station','beam-out');
 await move('venn',7,4);
 // Past Aegis during its round: Venn reads it from 8,4 and the team holds
 // until it walks north (a walk stops where a contact sees it).
 await move('venn',8,4);
 await waitForAegisRound(page);
 await move('venn',10,5);
 await expect(page.getByTestId('ground-combat-hud')).toHaveCount(0);
 const cue=page.getByTestId('ground-objective-edge');
 // If the follow camera still includes the landing pad, use the normal
 // camera-only pan toward the already explored east side.
 await page.getByTestId('ground-select-venn').focus();
 for(let i=0;i<8&&await cue.count()===0;i++){
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(100);
 }
 await page.screenshot({path:'test-results/ground-objective-edge-390.png'});
 await expect(cue).toBeVisible();
 await expect(cue).toHaveAttribute('data-station','beam-out');
 await expect(cue).toHaveCSS('pointer-events','none');
 // Independently verify the real station's SVG anchor is outside the camera.
 expect(await board.evaluate(node=>{
  const svg=node as SVGSVGElement,f=svg.viewBox.baseVal;
  const station=svg.querySelector<SVGGElement>('[data-testid="ground-landmark-beam-out"]');
  if(!station||station.getAttribute('data-fog')==='unknown')return false;
  const m=station.transform.baseVal.getItem(0).matrix;
  return m.e<f.x||m.e>f.x+f.width||m.f<f.y||m.f>f.y+f.height;
 })).toBe(true);
 const fog=await board.locator('[data-fog-state="unknown"]').count();
 const venn=page.getByTestId('ground-unit-venn');
 const x=await venn.getAttribute('data-grid-x'),y=await venn.getAttribute('data-grid-y');
 const focus=page.getByTestId('ground-objective-focus');
 await expect(focus).toBeVisible();
 const before=await board.getAttribute('viewBox');
 const snapshot=await page.evaluate(()=>localStorage.getItem('shadowops.star-adventures.ground-squad.v1'));
 await page.screenshot({path:'test-results/ground-objective-focus-before-390.png'});
 await focus.click();
 await expect(cue).toHaveCount(0);
 await expect(focus).toHaveCount(0);
 expect(await board.getAttribute('viewBox')).not.toBe(before);
 expect(await board.evaluate(node=>{
  const svg=node as SVGSVGElement,f=svg.viewBox.baseVal;
  const station=svg.querySelector<SVGGElement>('[data-testid="ground-landmark-beam-out"]');
  if(!station)return false;
  const m=station.transform.baseVal.getItem(0).matrix;
  return m.e>=f.x&&m.e<=f.x+f.width&&m.f>=f.y&&m.f<=f.y+f.height;
 })).toBe(true);
 expect(await board.locator('[data-fog-state="unknown"]').count()).toBe(fog);
 expect(await venn.getAttribute('data-grid-x')).toBe(x);
 expect(await venn.getAttribute('data-grid-y')).toBe(y);
 expect(await page.evaluate(()=>localStorage.getItem('shadowops.star-adventures.ground-squad.v1'))).toBe(snapshot);
 await page.screenshot({path:'test-results/ground-objective-focus-after-390.png'});
 await page.getByTestId('ground-camera-toggle').click();
 await page.getByTestId('ground-map-sector').selectOption('all');
 await expect(board).toHaveAttribute('viewBox','-72 0 1280 640');
 await expect(cue).toHaveCount(0);
 expect(await board.locator('[data-fog-state="unknown"]').count()).toBe(fog);
 expect(await venn.getAttribute('data-grid-x')).toBe(x);
 expect(await venn.getAttribute('data-grid-y')).toBe(y);
 await page.screenshot({path:'test-results/ground-objective-edge-overview-390.png'});
});
