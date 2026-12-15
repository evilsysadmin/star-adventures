import {expect,test,type Page} from '@playwright/test';
import {orderGroundOfficer as order} from './fixtures/browserStartProfiles';
import {serializeCombatReplay} from '../src/isoScenarioCombatReplay.ts';

// #463: saves written while the beacon still opened the separate laboratory
// board must keep what they proved and never reopen that board in play.
test.use({storageState:{cookies:[],origins:[]}});

const approach=[
 {type:'move',officer:'security',cell:'1:8'},{type:'move',officer:'security',cell:'5:8'},
 {type:'move',officer:'security',cell:'7:8'},{type:'end-turn'},
];
const legacy=(active:boolean,actions:object[])=>JSON.stringify({version:1,rescueRun:0,active,
 combat:JSON.parse(serializeCombatReplay('evacuation',actions as never))});

async function landBesideBeacon(page:Page,width:number){
 await page.setViewportSize({width,height:850});
 await page.goto('/');
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 await page.getByTestId('captain-transport').click();
 await page.getByTestId('transport-confirm').click();
 await expect(page.getByTestId('ground-squad-board')).toBeVisible();
 await order(page,'mira',7,6);
}
async function restoreLegacy(page:Page,raw:string){
 await page.evaluate(value=>localStorage.setItem('shadowops.star-adventures.physical-perimeter.v1',value),raw);
 await page.reload();
 await expect(page.getByTestId('ground-squad-board')).toBeVisible({timeout:25_000});
 await expect(page.getByTestId('ground-unit-mira')).toHaveAttribute('data-grid-x','7');
 // Never the laboratory, whatever the old save says.
 await expect(page.getByTestId('field-encounter-scene')).toHaveCount(0);
 await expect(page.getByTestId('tactical-lab-content')).toHaveCount(0);
}
async function objective(page:Page){
 await page.keyboard.press('o');
 const text=await page.getByTestId('surface-objective-perimeter').innerText();
 await page.keyboard.press('Escape');
 return text;
}

for(const width of [390,1280]){
 test('a legacy ceasefire keeps the perimeter settled without the old board at '+width,async({page})=>{
  test.setTimeout(150_000);
  await landBesideBeacon(page,width);
  await restoreLegacy(page,legacy(false,[...approach,{type:'parley',officer:'security'}]));
  await expect(page.getByTestId('field-resolution')).toContainText('Alto el fuego negociado');
  expect(await objective(page)).toContain('Tregua');
  // The beacon reports it instead of starting another encounter.
  await page.getByTestId('ground-select-mira').click();
  await page.getByTestId('ground-perimeter-contact').click();
  await expect(page.getByTestId('ground-perimeter-status')).toContainText('El perímetro ya está resuelto');
  await expect(page.getByTestId('ground-combat-hud')).toHaveCount(0);
  await page.screenshot({path:'test-results/legacy-perimeter-truce-'+width+'.png'});
 });

 test('a legacy fight in progress does not reopen the old board; the beacon uses the map at '+width,async({page})=>{
  test.setTimeout(150_000);
  await landBesideBeacon(page,width);
  await restoreLegacy(page,legacy(true,approach));
  await expect(page.getByTestId('field-resolution')).toHaveCount(0);
  expect(await objective(page)).toContain('Opcional');
  await page.getByTestId('ground-select-mira').click();
  await page.getByTestId('ground-perimeter-contact').click();
  await expect(page.getByTestId('ground-combat-hud')).toHaveAttribute('data-phase','squad');
  await expect(page.getByTestId('field-encounter-scene')).toHaveCount(0);
  // F5 in the new encounter still restores the map, not the laboratory.
  await page.reload();
  await expect(page.getByTestId('ground-combat-hud')).toHaveAttribute('data-phase','squad',{timeout:25_000});
  await expect(page.getByTestId('field-encounter-scene')).toHaveCount(0);
  await page.screenshot({path:'test-results/legacy-perimeter-active-'+width+'.png'});
 });
}

test('the old laboratory is only reachable with prototype views switched on',async({page})=>{
 await page.setViewportSize({width:1280,height:850});
 // The journal interface used to embed it on the bridge for every player.
 await page.addInitScript(()=>localStorage.setItem('shadowops.star-adventures.presentation.v1',
  JSON.stringify({version:1,layout:'journal',hints:true,muted:false,volume:.6})));
 await page.goto('/');
 await expect(page.getByTestId('game-shell')).toHaveAttribute('data-interface','journal',{timeout:25_000});
 await expect(page.getByTestId('tactical-mode-switcher')).toHaveCount(0);
 await expect(page.getByTestId('tactical-lab-toggle')).toHaveCount(0);
});
