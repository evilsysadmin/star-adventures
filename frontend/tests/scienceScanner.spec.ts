import {expect,test,type Page} from '@playwright/test';
import {orderGroundOfficer as order} from './fixtures/browserStartProfiles';

// Science scanner (decided 2026-12-16): Venn reads a contact through fog
// and walls within four cells, so the team can watch a sentry, its view and
// its round before stepping into its sight.
test.use({storageState:{cookies:[],origins:[]}});

async function land(page:Page,width:number,height:number){
  await page.setViewportSize({width,height});
  await page.goto('/');
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  await page.getByTestId('captain-transport').click({timeout:25_000});
  await page.getByTestId('transport-confirm').click();
  await expect(page.getByTestId('ground-squad-board').locator('polygon[data-cell-id]')).toHaveCount(216);
}

for(const [width,height] of [[1280,850],[390,844]] as const)
test('Venn scans Aegis from outside its view and the team can wait for its round at '+width,async({page})=>{
  test.setTimeout(120_000);
  await land(page,width,height);
  const aegis=page.getByTestId('ground-hostile-aegis');
  await order(page,'venn',7,4);
  await expect(aegis).toHaveCount(0);
  // 8,4: out of its view cone and hearing, within the scanner's four cells.
  await order(page,'venn',8,4);
  await expect(aegis).toHaveAttribute('data-sensed','true');
  await expect(aegis).toHaveAttribute('data-grid-x','11');
  await expect(aegis.locator('.ground-hostile-name')).toHaveText('Aegis · sensor');
  const cone=((await page.getByTestId('ground-hostile-watch-aegis').getAttribute('data-cells'))??'').split(' ');
  expect(cone).toEqual(expect.arrayContaining(['9,4','10,4','9,5']));
  expect(cone).not.toContain('8,4');
  await expect(page.getByTestId('ground-combat-hud')).toHaveCount(0);
  // A reading of a patrol is enough to hold position for its round.
  const wait=page.getByTestId('ground-wait');
  await expect(wait).toBeVisible();
  await page.screenshot({path:'test-results/science-scanner-'+width+'.png'});
  // The walk to 8,4 took three beats; one more and Aegis walks north (beat
  // 4). The scanner still follows it through the wall.
  await wait.click();
  await expect(aegis).toHaveAttribute('data-grid-y','2');
  await expect(aegis).toHaveAttribute('data-sensed','true');
  await expect(page.getByTestId('ground-combat-hud')).toHaveCount(0);
});
