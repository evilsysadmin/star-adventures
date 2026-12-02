import {expect,test} from '@playwright/test';

// Walking changes which industrial wall spans are known/visible, so the 3D
// court rebuilds its scene. It must REUSE its WebGL renderer: a new one per
// rebuild recompiles every shader synchronously, a visible 200-300 ms freeze.
test.use({storageState:{cookies:[],origins:[]}});

test('court scene rebuilds while walking without creating a new WebGL renderer',async({page})=>{
 test.setTimeout(120_000);
 await page.addInitScript(()=>{
  const w=window as unknown as {__courtContexts:number};w.__courtContexts=0;
  const original=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(this:HTMLCanvasElement,kind:string,...rest:unknown[]){
   if(/webgl/.test(kind)&&this.closest('[data-testid="ground-landing-court-3d"]'))w.__courtContexts++;
   return (original as (...a:unknown[])=>unknown).call(this,kind,...rest);
  } as typeof original;
 });
 await page.setViewportSize({width:1280,height:850});
 await page.goto('/');
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 await page.getByTestId('captain-transport').click({timeout:25_000});
 await page.getByTestId('transport-confirm').click();
 const board=page.getByTestId('ground-squad-board');
 await expect(board.locator('polygon[data-cell-id]')).toHaveCount(216);
 const court=page.getByTestId('ground-landing-court-3d');
 await expect(court).toHaveAttribute('data-renderer-state','ready',{timeout:20_000});
 await page.waitForTimeout(500);
 const buildsBefore=Number(await court.getAttribute('data-scene-builds'));
 const contextsBefore=await page.evaluate(()=>(window as unknown as {__courtContexts:number}).__courtContexts);
 expect(contextsBefore).toBeGreaterThan(0);
 // A real plan+confirm walk across the yard (Venn lands at 2,3) and back.
 const venn=page.getByTestId('ground-unit-venn');
 for(const [x,y] of [[5,4],[2,3]]){
  await page.keyboard.press('1');
  const target=board.locator('polygon[data-cell-id="'+x+','+y+'"]');
  await target.click({force:true});
  await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview-mode','planned');
  await target.click({force:true});
  await expect(venn).toHaveAttribute('data-grid-x',String(x),{timeout:20_000});
  await expect(venn).toHaveAttribute('data-grid-y',String(y),{timeout:20_000});
  // Let the walk (and the camera following it) settle before the next plan.
  await expect(venn).toHaveAttribute('data-walk-phase','idle',{timeout:20_000});
  await page.waitForTimeout(400);
 }
 await page.waitForTimeout(500);
 const buildsAfter=Number(await court.getAttribute('data-scene-builds'));
 const contextsAfter=await page.evaluate(()=>(window as unknown as {__courtContexts:number}).__courtContexts);
 // The walk really changed the 3D layout...
 expect(buildsAfter).toBeGreaterThan(buildsBefore);
 // ...and every rebuild reused the same renderer.
 expect(contextsAfter).toBe(contextsBefore);
 await expect(court).toHaveAttribute('data-renderer-state','ready');
});
