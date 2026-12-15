import {expect,test} from '@playwright/test';
import {identifiedGearStorageState,orderGroundOfficer as order} from './fixtures/browserStartProfiles';

// Decided 2026-12-15: hailing the contacts at the K-47 beacon starts the same
// turn-based encounter on the landing map, where the team stands. The old
// separate tactical board never opens. With the Veil comms aboard, Mira can
// then agree a ceasefire by radio, which settles the optional perimeter.
test.use({storageState:identifiedGearStorageState(['encrypted-comms'])});

for(const [width,height] of [[390,844],[1280,850]] as const)
test('the beacon starts the map encounter and its ceasefire settles the perimeter at '+width,async({page})=>{
 test.setTimeout(180_000);
 await page.setViewportSize({width,height});
 await page.goto('/');
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 await page.getByTestId('captain-transport').click();
 await page.getByTestId('transport-confirm').click();
 const board=page.getByTestId('ground-squad-board'),hud=page.getByTestId('ground-combat-hud');
 await expect(board).toBeVisible();
 await expect(page.getByTestId('ground-perimeter-contact')).toHaveCount(0);
 // Mira beside the beacon (7,5): far from both contacts, no fight yet.
 await order(page,'mira',7,6);
 await expect(hud).toHaveCount(0);
 const contact=page.getByTestId('ground-perimeter-contact');
 await expect(contact).toBeEnabled();
 await page.screenshot({path:'test-results/beacon-contact-'+width+'.png'});
 await contact.click();
 // The encounter starts here, on this map, with the officers where they stand.
 await expect(hud).toHaveAttribute('data-phase','squad');
 await expect(hud).toHaveAttribute('data-round','1');
 await expect(page.getByTestId('field-encounter-scene')).toHaveCount(0);
 await expect(board).toBeVisible();
 await expect(page.getByTestId('ground-perimeter-status')).toContainText('Mira abre canal desde la baliza');
 await expect(page.getByTestId('ground-unit-mira')).toHaveAttribute('data-grid-x','7');
 await expect(page.getByTestId('ground-unit-mira')).toHaveAttribute('data-grid-y','6');
 await page.screenshot({path:'test-results/beacon-encounter-'+width+'.png'});
 // F5 resumes the same encounter, still on the map.
 await page.reload();
 await expect(hud).toHaveAttribute('data-phase','squad',{timeout:25_000});
 await expect(page.getByTestId('field-encounter-scene')).toHaveCount(0);
 // Mira negotiates by radio: the ceasefire ends the encounter in place.
 await page.getByTestId('ground-select-mira').click();
 const parley=page.getByTestId('ground-combat-parley');
 await expect(parley).toHaveText('Tregua por radio');
 await parley.click();
 await expect(hud).toHaveCount(0,{timeout:10_000});
 await expect(page.getByTestId('field-resolution')).toContainText('Alto el fuego negociado');
 const proof=await page.evaluate(()=>JSON.parse(localStorage.getItem('shadowops.star-adventures.perimeter-encounter.v1')||'null'));
 expect(proof?.resolved).toBe('truce');
 // The result outlives F5, and the beacon now says so.
 await page.reload();
 await expect(board).toBeVisible({timeout:25_000});
 await expect(page.getByTestId('field-resolution')).toContainText('Alto el fuego negociado');
 const terms=page.getByTestId('ground-truce-terms');
 if(await terms.count())await page.keyboard.press('Escape');
 await page.keyboard.press('o');
 await expect(page.getByTestId('surface-objective-perimeter')).toContainText('Tregua');
 await page.keyboard.press('Escape');
 await page.getByTestId('ground-select-mira').click();
 await contact.click();
 await expect(page.getByTestId('ground-perimeter-status')).toContainText('El perímetro ya está resuelto');
 await expect(hud).toHaveCount(0);
});
