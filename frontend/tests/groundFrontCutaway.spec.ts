import {expect,test} from '@playwright/test';

// Real landing: the plaza where the crew walks must read as ground, not as
// the roof of the building on the camera-facing blocked row in front of it.
test.use({storageState:{cookies:[],origins:[]}});

for(const [width,height] of [[1280,850],[390,844]]){
 test('camera-facing south row is a low parapet, never a facade over walkable floor '+width,async({page})=>{
  test.setTimeout(90_000);
  await page.setViewportSize({width,height});
  await page.goto('/');
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  await page.getByTestId('captain-transport').click({timeout:25_000});
  await page.getByTestId('transport-confirm').click();
  const board=page.getByTestId('ground-squad-board');
  await expect(board.locator('polygon[data-cell-id]')).toHaveCount(216);
  const court=page.getByTestId('ground-landing-court-3d');
  await expect(court).toHaveAttribute('data-hangar-ready',/true|false/,{timeout:20_000});
  await page.waitForTimeout(500);
  await page.screenshot({path:'test-results/ground-front-cutaway-'+width+'.png'});
  // In world units: the SVG parapet top stays within a short rise of its
  // own blocked tiles, so the walkable row 6 behind it is never covered.
  const parapets=board.locator('[data-render-class="front-cutaway-parapet"]');
  const n=await parapets.count();
  expect(n).toBeGreaterThan(0);
  const overlap=await board.evaluate(svg=>{
   const ctm=(svg as SVGSVGElement).getScreenCTM()!;
   const scale=ctm.a;
   const out:number[]=[];
   for(const g of svg.querySelectorAll<SVGGElement>('[data-render-class="front-cutaway-parapet"]')){
    const box=g.getBBox();
    // Row 7 tiles' top corner is at y=52+(x+7)*20-20; the parapet may not
    // reach more than one tile-height (20) above its own back edge.
    const cells=(g.getAttribute('data-footprint')??'').split(' ').map(k=>k.split(',').map(Number));
    const back=Math.min(...cells.map(([x,y])=>52+(x+y)*20-20));
    out.push((back-box.y)*scale);
   }
   return Math.max(...out);
  });
  expect(overlap).toBeLessThanOrEqual(12);
 });
}
