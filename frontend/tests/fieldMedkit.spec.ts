import {expect,test} from '@playwright/test';
import {aegisMedkitStorageState} from './fixtures/browserStartProfiles';

// The field medkit taken from Aegis gives Venn's basic medical training the
// one point it lacks: she can attend the civilians without Mira.
test.use({storageState:aegisMedkitStorageState()});

for(const width of [390,1280])
test('Venn attends the civilians with the Aegis medkit at '+width,async({page})=>{
 test.setTimeout(120_000);
 await page.setViewportSize({width,height:850});
 await page.goto('/');
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 // Recognisable Aegis gear: the hold explains it without any analysis.
 // (Nothing to analyse, so no «Bodega» shortcut: the hold is in the journal.)
 await expect(page.getByTestId('mission-open-cargo')).toHaveCount(0);
 await page.getByTestId('game-journal-toggle').click();
 await expect(page.getByTestId('ship-cargo-count')).toHaveText('TODO IDENTIFICADO');
 const effect=page.getByTestId('ship-cargo-effect-field-medkit');
 await effect.scrollIntoViewIfNeeded();
 await expect(effect).toContainText('Suma 1 a Medicina');
 await page.screenshot({path:'test-results/field-medkit-hold-'+width+'.png'});
 await page.getByTestId('game-journal-close').click();
 await page.getByTestId('captain-transport').click();
 await expect(page.getByTestId('transport-gear')).toContainText('Suma 1 a Medicina');
 await page.getByTestId('transport-confirm').click();
 const board=page.getByTestId('ground-squad-board');
 await expect(board).toBeVisible();
 await page.getByTestId('ground-select-venn').click();
 await expect(page.getByTestId('ground-select-venn')).toHaveAttribute('aria-pressed','true');
 await page.waitForTimeout(300);
 const face=page.getByTestId('ground-waypoint-metal-face-relief-point');
 await expect(face).toBeVisible();
 const b=(await board.boundingBox())!,f=(await face.boundingBox())!;
 await board.click({position:{x:f.x+f.width/2-b.x,y:f.y+f.height/2-b.y}});
 const context=page.getByTestId('ground-station-context');
 await expect(context).toBeVisible();
 await expect(page.getByTestId('ground-station-medkit')).toContainText('+1 a Medicina');
 await expect(context).toContainText('Operador: Nara Venn');
 await page.screenshot({path:'test-results/field-medkit-'+width+'.png'});
 await page.getByTestId('ground-station-use').click();
 await expect(page.getByTestId('ground-current-notice'))
  .toContainText('Evacuación completada por Nara Venn con el botiquín de campaña',{timeout:20_000});
 const actions=()=>page.evaluate(()=>(JSON.parse(
  localStorage.getItem('shadowops.star-adventures.outpost-orders.v1')||'{}').actions??[]));
 await expect.poll(async()=>(await actions()).length).toBe(2);
 expect((await actions())[0]).toMatchObject({type:'record',incidentId:'field-medical-evacuation',witnesses:['venn']});
 await page.reload();
 await expect(board).toBeVisible({timeout:25_000});
 expect((await actions()).length).toBe(2);
});
