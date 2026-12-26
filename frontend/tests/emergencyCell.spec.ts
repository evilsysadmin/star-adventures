import {expect,test} from '@playwright/test';
import {aegisMedkitStorageState,orderGroundOfficer as order} from './fixtures/browserStartProfiles';

// The Aegis energy cell is a one-shot way out: mid-encounter, the team beams
// up from where it stands. Spent, it stays in the hold and never works again.
test.use({storageState:aegisMedkitStorageState('k47:aegis:energy-cell')});

for(const [width,height] of [[390,844],[1280,850]] as const)
test('the team escapes an encounter with the Aegis energy cell, once, at '+width,async({page})=>{
 test.setTimeout(180_000);
 await page.setViewportSize({width,height});
 await page.goto('/');
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 await page.getByTestId('captain-transport').click();
 await expect(page.getByTestId('transport-gear')).toContainText('transporte de emergencia');
 await page.getByTestId('transport-confirm').click();
 await expect(page.getByTestId('ground-squad-board')).toBeVisible();
 const hud=page.getByTestId('ground-combat-hud');
 await order(page,'venn',7,4);
 await order(page,'venn',9,4);
 await order(page,'venn',10,4);
 await expect(hud).toHaveAttribute('data-phase','squad');
 await page.screenshot({path:'test-results/emergency-cell-button-'+width+'.png'});
 // Two steps: the order explains what it costs before it is spent.
 await page.getByTestId('ground-emergency-return').click();
 await expect(page.getByTestId('ground-emergency-context')).toContainText('un solo uso',{ignoreCase:true});
 await expect(page.getByTestId('ground-emergency-combat')).toContainText('Se abandona el combate');
 await page.screenshot({path:'test-results/emergency-cell-confirm-'+width+'.png'});
 await page.getByTestId('ground-emergency-confirm').click();
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 expect(JSON.parse(await page.evaluate(()=>localStorage.getItem('shadowops.star-adventures.ship-consumed.v1')||'null')))
  .toEqual({version:1,used:['k47:aegis:energy-cell']});
 // F5 does not refill it: the hold marks it spent and the next team lands without it.
 await page.reload();
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 await page.getByTestId('game-journal-toggle').click();
 const spent=page.getByTestId('ship-cargo-spent-energy-cell');
 await spent.scrollIntoViewIfNeeded();
 await expect(spent).toContainText('Gastada');
 await page.screenshot({path:'test-results/emergency-cell-hold-'+width+'.png'});
 await page.getByTestId('game-journal-close').click();
 await page.getByTestId('captain-transport').click();
 await expect(page.getByTestId('transport-gear')).toHaveCount(0);
 await page.getByTestId('transport-confirm').click();
 await expect(page.getByTestId('ground-squad-board')).toBeVisible();
 await expect(page.getByTestId('ground-emergency-return')).toHaveCount(0);
});
