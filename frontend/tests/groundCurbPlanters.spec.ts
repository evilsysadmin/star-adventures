import {expect,test} from '@playwright/test';

// Real captain -> transport -> landing: the south cutaway curb is planted,
// and greenery only grows on real, discovered blocked curb cells.
test.use({storageState:{cookies:[],origins:[]}});

for(const [width,height] of [[1280,850],[390,844]]){
 test('south curb carries hedges, a bench and end lamps on blocked cells only '+width,async({page})=>{
  test.setTimeout(90_000);
  await page.setViewportSize({width,height});
  await page.goto('/');
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  await page.getByTestId('captain-transport').click({timeout:25_000});
  await page.getByTestId('transport-confirm').click();
  const board=page.getByTestId('ground-squad-board');
  await expect(board.locator('polygon[data-cell-id]')).toHaveCount(216);
  const planters=page.getByTestId('ground-curb-planters');
  await expect(planters).toHaveAttribute('pointer-events','none');
  const report=await board.evaluate(root=>{
   const cells=[...root.querySelectorAll('[data-planter-cell]')].map(n=>n.getAttribute('data-planter-cell')!);
   const material=(k:string)=>root.querySelector('[data-cell-id="'+k+'"]')?.getAttribute('data-ground-material');
   const fog=(k:string)=>root.querySelector('[data-fog-cell="'+k+'"]')?.getAttribute('data-fog-state');
   return {count:cells.length,cells:[...new Set(cells)],
    notWall:cells.filter(k=>material(k)!=='wallstone'),
    unknown:cells.filter(k=>fog(k)==='unknown')};
  });
  expect(report.count).toBeGreaterThanOrEqual(9);
  // One bench, set into the curb (blocked), with no hedge on its cell.
  const benches=await board.locator('[data-curb-bench-cell]').evaluateAll(n=>n.map(e=>e.getAttribute('data-curb-bench-cell')!));
  expect(benches.length).toBe(1);
  expect(benches[0].endsWith(',7')).toBe(true);
  await expect(board.locator('[data-cell-id="'+benches[0]+'"]')).toHaveAttribute('data-ground-material','wallstone');
  expect(report.cells).not.toContain(benches[0]);
  // The extraction pad (4,6) stands behind 4,7: its curb stays clear.
  expect(report.cells).not.toContain('4,7');
  expect(report.cells.every(k=>k.endsWith(',7'))).toBe(true);
  expect(report.notWall).toEqual([]);
  expect(report.unknown).toEqual([]);
  // Lamp posts frame the curb run: blocked, discovered curb cells only.
  const lamps=await board.locator('[data-curb-lamp-cell]').evaluateAll(n=>n.map(e=>e.getAttribute('data-curb-lamp-cell')!));
  expect(lamps.length).toBe(2);
  for(const k of lamps){
   expect(k.endsWith(',7')).toBe(true);
   await expect(board.locator('[data-cell-id="'+k+'"]')).toHaveAttribute('data-ground-material','wallstone');
  }
  // Hedges never take a tap meant for the officer standing behind them.
  const venn=page.getByTestId('ground-unit-venn');
  const box=(await venn.boundingBox())!;
  const hit=await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.closest('[data-testid="ground-curb-planters"]')!==null,
    [box.x+box.width/2,box.y+box.height*.6]);
  expect(hit).toBe(false);
  await page.screenshot({path:'test-results/ground-curb-planters-'+width+'.png'});
 });
}
