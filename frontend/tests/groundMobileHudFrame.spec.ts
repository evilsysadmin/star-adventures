import {expect,test} from '@playwright/test';

// Real captain -> transport -> landing on phones: one compact top HUD row.
test.use({storageState:{cookies:[],origins:[]}});

for(const width of [360,390,430]){
 test('phone landing HUD: single top row, no title, nothing overlaps '+width,async({page})=>{
  test.setTimeout(90_000);
  await page.setViewportSize({width,height:800});
  await page.goto('/');
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  await page.getByTestId('captain-transport').click({timeout:25_000});
  await page.getByTestId('transport-confirm').click();
  await expect(page.getByTestId('ground-squad-board').locator('polygon[data-cell-id]')).toHaveCount(216);
  await page.screenshot({path:'test-results/ground-mobile-hud-'+width+'.png'});
  await expect(page.locator('.game-identity')).toBeHidden();
  const box=async(id:string)=>(await page.getByTestId(id).boundingBox())!;
  const ids=['ground-squad-toggle','game-journal-toggle','tactical-lab-toggle','game-menu-open'];
  const row=await Promise.all(ids.map(box));
  for(const b of row){
   expect(b.y).toBeLessThan(12);
   expect(b.height).toBeGreaterThanOrEqual(36); // touch target
   expect(b.x).toBeGreaterThanOrEqual(0);
   expect(b.x+b.width).toBeLessThanOrEqual(width);
  }
  // The view toggles never collide with the shell chips.
  const toggles=(await page.locator('.firstperson-top').boundingBox())!;
  // At least 6px of air, even with wider CI system fonts.
  expect(toggles.x+toggles.width).toBeLessThanOrEqual(row[1].x-6);
  // The briefing sits right under the row (was ~83px), not over it.
  const mission=(await page.locator('.mission-transmission').boundingBox())!;
  expect(mission.y).toBeGreaterThanOrEqual(row[0].y+row[0].height);
  expect(mission.y).toBeLessThan(60);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  // Still functional.
  await page.getByTestId('game-menu-open').click();
  await expect(page.getByRole('dialog')).toBeVisible();
 });
}
