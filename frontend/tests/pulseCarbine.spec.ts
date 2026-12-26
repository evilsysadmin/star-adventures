import {expect,test} from '@playwright/test';
import {aegisMedkitStorageState,groundCell as cell,orderGroundOfficer as order} from './fixtures/browserStartProfiles';

// The Aegis carbine banked from an earlier landing: Venn, first of the team
// without tactical training, carries it and drops Aegis with one shot.
test.use({storageState:aegisMedkitStorageState('k47:aegis:pulse-carbine')});

for(const [width,height] of [[390,844],[1280,850]] as const)
test('Venn carries the Aegis carbine and fires heavy at '+width,async({page})=>{
 test.setTimeout(180_000);
 await page.setViewportSize({width,height});
 await page.goto('/');
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 await page.getByTestId('captain-transport').click();
 await expect(page.getByTestId('transport-gear')).toContainText('Disparo pesado');
 await page.getByTestId('transport-confirm').click();
 await expect(page.getByTestId('ground-squad-board')).toBeVisible();
 const hud=page.getByTestId('ground-combat-hud');
 await order(page,'venn',7,4);
 await order(page,'venn',9,4);
 await order(page,'venn',10,4);
 await expect(hud).toHaveAttribute('data-phase','squad');
 await expect(page.getByTestId('ground-combat-carbine')).toContainText('Carabina de pulsos: Venn · disparo pesado');
 const aegis=page.getByTestId('ground-hostile-aegis');
 await expect(aegis).toHaveAttribute('data-hp','2');
 await page.getByTestId('ground-select-venn').click();
 await cell(page,11,3).click({force:true});
 await expect(page.getByTestId('ground-move-status')).toContainText('Disparo de Venn a Incursor Aegis: −2 (PV 0) · carabina de pulsos');
 // The verdict above Aegis stays whole inside the board, also on a phone.
 const label=(await page.getByTestId('ground-move-preview-label').boundingBox())!,
  shown=(await page.getByTestId('ground-squad-board').boundingBox())!;
 expect(label.x).toBeGreaterThanOrEqual(shown.x);
 expect(label.x+label.width).toBeLessThanOrEqual(Math.min(shown.x+shown.width,width));
 await page.screenshot({path:'test-results/pulse-carbine-aim-'+width+'.png'});
 await cell(page,11,3).click({force:true});
 // One shot: Aegis falls where it stood.
 const body=page.getByTestId('ground-fallen-contact-aegis');
 await expect(body).toHaveCount(1,{timeout:10_000});
 await expect(aegis).toHaveCount(0);
 // F5 replays the same encounter with the same carbine.
 await page.reload();
 await expect(body).toHaveCount(1,{timeout:25_000});
 await expect(aegis).toHaveCount(0);
 await expect(page.getByTestId('ground-combat-carbine')).toContainText('Venn');
});
