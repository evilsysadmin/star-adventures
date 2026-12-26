import {expect,test} from '@playwright/test';
import {identifiedGearStorageState,orderGroundOfficer as order,waitGroundBeats} from './fixtures/browserStartProfiles';

// Gear recovered and identified on an earlier landing changes the next one:
// the team can pass closer unnoticed, and settle a contact from a distance.
test.use({storageState:identifiedGearStorageState()});

for(const [width,height] of [[390,844],[1280,850]] as const)
test('identified gear avoids the contact and then ends it by radio at '+width,async({page})=>{
 test.setTimeout(120_000);
 await page.setViewportSize({width,height});
 await page.goto('/');
 await page.getByTestId('captain-transport').click({timeout:25_000});
 await expect(page.getByTestId('transport-gear')).toContainText('por radio');
 await page.screenshot({path:'test-results/field-gear-transport-'+width+'.png'});
 await page.getByTestId('transport-confirm').click();
 await expect(page.getByTestId('ground-squad-board')).toBeVisible();
 const hud=page.getByTestId('ground-combat-hud');
 // Eight cells to 7,4 take two beats; three more reach 10,4 in the third,
 // with Aegis still at its post. Without the jammer the walk would stop at
 // 9,4 and start the encounter.
 await order(page,'venn',7,4);
 await order(page,'venn',10,4);
 await expect(page.getByTestId('ground-hostile-aegis')).toBeVisible();
 await expect(hud).toHaveCount(0);
 await page.reload();
 await expect(page.getByTestId('ground-unit-venn')).toHaveAttribute('data-grid-x','10',{timeout:25_000});
 // Beside Aegis, it hears her: alerted, not fighting yet. Holding there,
 // it hears her again and the encounter starts.
 await order(page,'venn',11,4);
 await expect(page.getByTestId('ground-hostile-aegis')).toHaveAttribute('data-alerted','true');
 await expect(hud).toHaveCount(0);
 await waitGroundBeats(page,1);
 await expect(hud).toHaveAttribute('data-phase','squad');
 // Venn cannot negotiate; Dorn can, from the landing area, without moving.
 const parley=page.getByTestId('ground-combat-parley');
 await page.getByTestId('ground-select-venn').click();
 await expect(parley).toBeDisabled();
 await page.reload();
 await expect(hud).toHaveAttribute('data-phase','squad',{timeout:25_000});
 await page.getByTestId('ground-select-dorn').click();
 await expect(parley).toBeEnabled();
 await expect(parley).toHaveText('Tregua por radio');
 // The longer label keeps every combat order on one row.
 const oneRow=async()=>{
  const [first,last,panel]=[(await parley.boundingBox())!,
   (await page.getByTestId('ground-combat-end-turn').boundingBox())!,(await hud.boundingBox())!];
  expect(last.y).toBe(first.y);
  expect(last.x+last.width).toBeLessThanOrEqual(panel.x+panel.width);
 };
 await oneRow();
 // Also with wider fallback fonts, as on CI.
 const wide=await page.addStyleTag({content:'.ground-combat-actions button{letter-spacing:.12em!important}'});
 await oneRow();
 await wide.evaluate(node=>(node as Element).remove());
 await page.screenshot({path:'test-results/field-gear-radio-'+width+'.png'});
 await parley.click();
 await expect(hud).toHaveCount(0,{timeout:10_000});
 await expect(page.getByTestId('ground-hostile-aegis')).toHaveCount(0);
 // The settled encounter also replays after F5.
 await page.reload();
 await expect(page.getByTestId('ground-unit-venn')).toHaveAttribute('data-grid-x','11',{timeout:25_000});
 await expect(hud).toHaveCount(0);
 await expect(page.getByTestId('ground-hostile-aegis')).toHaveCount(0);
});
