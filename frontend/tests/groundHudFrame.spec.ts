import {expect,test} from '@playwright/test';
import {enablePrototypeViews} from './fixtures/browserStartProfiles';

// Real captain -> transport -> landing: the world, not a web header, owns the top.
test.use({storageState:{cookies:[],origins:[]}});

for(const [width,height] of [[1280,850],[1920,926],[390,844]]){
 test('landing HUD frame: no header band or floating caption, controls still usable '+width,async({page})=>{
  test.setTimeout(90_000);
  await page.setViewportSize({width,height});
  await page.goto('/');
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  await page.getByTestId('captain-transport').click({timeout:25_000});
  await page.getByTestId('transport-confirm').click();
  await expect(page.getByTestId('ground-squad-board').locator('polygon[data-cell-id]')).toHaveCount(216);
  await page.screenshot({path:'test-results/ground-hud-frame-'+width+'.png'});
  // The location stays in the accessibility tree for assistive tech.
  await expect(page.getByTestId('explore-area')).toContainText('Superficie planetaria');
  const menu=page.getByTestId('game-menu-open');
  await expect(menu).toBeVisible();
  if(width>700){
   await expect(page.locator('.game-identity')).toBeHidden();
   const box=(await page.getByTestId('explore-area').boundingBox())!;
   expect(box.width).toBeLessThanOrEqual(1);
   // HUD chips stay compact, in the top-right corner.
   const chip=(await menu.boundingBox())!;
   expect(chip.height).toBeLessThanOrEqual(36);
   expect(chip.y).toBeLessThan(24);
   expect(chip.x+chip.width).toBeGreaterThan(width-40);
   await enablePrototypeViews(page);
   // View toggles sit on the same top row, grouped right, clear of the chips.
   const toggle=(await page.getByTestId('ground-squad-toggle').boundingBox())!;
   expect(toggle.y).toBeLessThan(24);
   expect(toggle.x).toBeGreaterThan(width/2);
   const journal=(await page.getByTestId('game-journal-toggle').boundingBox())!;
   expect(toggle.x+toggle.width).toBeLessThan(journal.x);
  }
  // Still functional: the menu opens the pause dialog.
  await menu.click();
  await expect(page.getByRole('dialog')).toBeVisible();
 });
}
