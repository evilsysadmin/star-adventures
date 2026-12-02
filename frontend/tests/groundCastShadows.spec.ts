import {expect,test} from '@playwright/test';

// Real captain -> transport -> landing: directional cast shadows on the floor.
test.use({storageState:{cookies:[],origins:[]}});

for(const [width,height] of [[1920,926],[390,844]]){
 test('discovered architecture and officers cast down-left shadows '+width,async({page})=>{
  test.setTimeout(90_000);
  await page.setViewportSize({width,height});
  await page.goto('/');
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  await page.getByTestId('captain-transport').click({timeout:25_000});
  await page.getByTestId('transport-confirm').click();
  const board=page.getByTestId('ground-squad-board');
  await expect(board.locator('polygon[data-cell-id]')).toHaveCount(216);
  const layer=page.getByTestId('ground-cast-shadows');
  const count=await layer.locator('polygon').count();
  expect(count).toBeGreaterThan(3);
  // Stations cast onto the plaza; the camera-facing south industrial curb
  // (a knee-high cutaway on row 7) casts no building-length shadow.
  const cells=await layer.locator('[data-shadow-cell]').evaluateAll(n=>n.map(e=>e.getAttribute('data-shadow-cell')));
  expect(cells.filter(c=>c!.endsWith(',7'))).toEqual([]);
  expect(cells).toContain('6,4');
  // Only discovered blocked cells cast: none from unknown fog.
  const fromUnknown=await board.evaluate(root=>{
   const unknown=new Set([...root.querySelectorAll('[data-fog-state="unknown"]')].map(c=>c.getAttribute('data-fog-cell')));
   return [...root.querySelectorAll('[data-shadow-cell]')].filter(s=>unknown.has(s.getAttribute('data-shadow-cell'))).length;
  });
  expect(fromUnknown).toBe(0);
  // Shadows never intercept clicks/taps on the ground.
  await expect(layer).toHaveAttribute('pointer-events','none');
  await expect(page.getByTestId('ground-officer-cast-shadow-venn')).toHaveCount(1);
  await page.screenshot({path:'test-results/ground-cast-shadows-'+width+'.png'});
 });
}
