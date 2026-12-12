import { test, expect, type Page } from '@playwright/test';
import {freshCaptainStorageState} from './fixtures/browserStartProfiles';

async function openVault(page: Page) {
  await page.getByTestId('mandate-archive').locator('summary').first().click();
  await page.getByTestId('mandate-vault').locator('summary').first().click();
  await expect(page.getByTestId('mandate-classified-log')).toBeVisible();
}
async function visitCore(page: Page) {
  // Bridge 3:5 N -> transporter 4:6 -> surface spawn 4:5 N -> archive at 2:2.
  await page.getByTestId('explore-right').click();
  await page.getByTestId('explore-forward').click();
  await page.getByTestId('explore-right').click();
  await page.getByTestId('explore-use').click();
  await page.getByTestId('transport-confirm').click();
    // Explicit rollback for this first-person regression journey.
    await expect(page.getByTestId('ground-squad-board')).toBeVisible();
    await page.getByTestId('ground-squad-toggle').click();
  await page.getByTestId('explore-forward').click();
  await page.getByTestId('explore-forward').click();
  await page.getByTestId('explore-left').click();
  await page.getByTestId('explore-forward').click();
  await page.getByTestId('explore-forward').click();
  await page.getByTestId('explore-right').click();
  await expect(page.getByTestId('explore-target')).toContainText('Archivo de sensores');
}

test('actual technical retrieval is private, credited to Venn, replayed after F5 and deliberately publishable', async ({page}) => {
  await page.setViewportSize({width:390,height:850});
  await page.goto('/');
  await openVault(page);
  await expect(page.getByTestId('mandate-covert-status')).toHaveText('Pendiente');
  await expect(page.getByTestId('mandate-recover')).toHaveCount(0);
  await visitCore(page);
  await expect(page.getByTestId('mandate-covert-status')).toHaveText('Pendiente');
  await page.getByTestId('explore-use').click();
  await expect(page.getByTestId('core-report')).toContainText('Núcleo asegurado por Nara Venn');
  await expect(page.getByTestId('mandate-covert-status')).toHaveText('Completada');
  await expect(page.getByTestId('mandate-legacy-core')).toHaveCount(0);
  await expect(page.getByTestId('mandate-knowledge')).toContainText('La oficial científica conoce');
  await expect(page.getByTestId('mandate-public-log')).not.toContainText('Pruebas recuperadas');
  await expect.poll(() => page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('shadowops.star-adventures.outpost-orders.v1') || '{}');
    return raw.actions?.filter((a: {incidentId?:string}) => a.incidentId === 'field-core-extracted')?.length;
  })).toBe(2);
  await page.reload();
  await openVault(page);
  await expect(page.getByTestId('mandate-covert-status')).toHaveText('Completada');
  await expect(page.getByTestId('mandate-knowledge')).not.toContainText('primer oficial también');
  await page.getByTestId('mandate-inform').click();
  await expect(page.getByTestId('mandate-knowledge')).toContainText('primer oficial también está informado');
  await page.getByTestId('mandate-publish').click();
  await expect(page.getByTestId('mandate-public-events')).toContainText('Pruebas recuperadas');
  await expect(page.getByTestId('mandate-public-log')).not.toContainText('Recuperación discreta');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({path:'test-results/core-recovery-real-390.png',fullPage:true});
  await page.setViewportSize({width:1280,height:900});
  await expect(page.getByTestId('mandate-covert-status')).toHaveText('Completada');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({path:'test-results/core-recovery-real-1280.png',fullPage:true});
});

test('unqualified away squad cannot invent a covert success even at the correct physical archive', async ({page}) => {
  await page.goto('/');
  await page.getByTestId('away-slot-0').selectOption('varela');
  await page.getByTestId('away-slot-2').selectOption('solan');
  await openVault(page);
  await visitCore(page);
  await page.getByTestId('explore-use').click();
  await expect(page.getByTestId('core-report')).toContainText('Acceso insuficiente');
  await expect(page.getByTestId('mandate-covert-status')).toHaveText('Pendiente');
  await expect(page.getByTestId('mandate-knowledge')).toHaveCount(0);
  await page.reload();
  await openVault(page);
  await expect(page.getByTestId('mandate-covert-status')).toHaveText('Pendiente');
});

test('consciously refusing covert order prevents later extraction', async ({page}) => {
  await page.goto('/');
  await openVault(page);
  await page.getByTestId('mandate-refuse').click();
  await expect(page.getByTestId('mandate-covert-status')).toHaveText('Rechazada');
  await visitCore(page);
  await page.getByTestId('explore-use').click();
  await expect(page.getByTestId('core-report')).toContainText('ya está resuelta');
  await expect(page.getByTestId('mandate-covert-status')).toHaveText('Rechazada');
  await expect(page.getByTestId('mandate-public-log')).not.toContainText('directiva');
});

test('old simulated covert success remains readable, labelled and resettable without forged physical evidence', async ({page}) => {
  await page.goto('/');
  const old = { saveVersion:1, mandateId:'outpost-orders', actions:[
    {type:'record',incidentId:'sensor-core-recovered',orderId:'recover-core',
      kind:'evidence',witnesses:['venn'],public:false},
    {type:'resolve',orderId:'recover-core',incidentId:'sensor-core-recovered',status:'completed'},
  ] };
  await page.evaluate(data => localStorage.setItem(
    'shadowops.star-adventures.outpost-orders.v1', JSON.stringify(data)),old);
  await page.reload();
  await openVault(page);
  await expect(page.getByTestId('mandate-covert-status')).toHaveText('Completada');
  await expect(page.getByTestId('mandate-legacy-core')).toContainText('simulación anterior');
  await page.getByTestId('mandate-reset').click();
  await expect(page.getByTestId('mandate-covert-status')).toHaveText('Pendiente');
  await visitCore(page);
  await page.getByTestId('explore-use').click();
  await expect(page.getByTestId('mandate-covert-status')).toHaveText('Completada');
  await expect(page.getByTestId('mandate-legacy-core')).toHaveCount(0);
});


test.describe('fresh tactical archive',()=>{
 test.use({storageState:freshCaptainStorageState()});
 for(const width of [390,1280]){
 test('tactical archive uses actual selected operator and retains private journal '+width,async({page})=>{
  test.setTimeout(120000);
  await page.setViewportSize({width,height:850});
  await page.goto('/');
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25000});
  await page.getByTestId('captain-transport').click();
  await page.getByTestId('transport-confirm').click();
  const board=page.getByTestId('ground-squad-board');
  await expect(board).toBeVisible();
  const select=async(id:string)=>{
    await page.getByTestId('ground-select-'+id).click();
    await expect(page.getByTestId('ground-select-'+id)).toHaveAttribute('aria-pressed','true');
    await page.waitForTimeout(300);
  };
  const inspect=async()=>{
    const face=page.getByTestId('ground-waypoint-metal-face-sensor-vault');
    await expect(face).toBeVisible();
    const b=await board.boundingBox(),f=await face.boundingBox();
    if(!b||!f)throw Error('Missing archive projection');
    await board.click({position:{x:f.x+f.width/2-b.x,y:f.y+f.height/2-b.y}});
    await expect(page.getByTestId('ground-station-context')).toBeVisible();
    await expect(page.getByTestId('ground-station-use')).toBeEnabled();
  };
  const history=()=>page.evaluate(()=>{
    const raw=JSON.parse(localStorage.getItem('shadowops.star-adventures.outpost-orders.v1')||'{}');
    return (raw.actions??[]).filter((a:{incidentId?:string})=>a.incidentId==='field-core-extracted');
  });
  await select('dorn');
  await inspect();
  await expect(page.getByTestId('ground-station-context')).toContainText('Nara Venn');
  await page.screenshot({path:'test-results/ground-context-archive-'+width+'.png'});
  await page.getByTestId('ground-station-use').click();
  await expect(page.getByTestId('ground-current-notice')).toContainText('Acceso insuficiente: Kael Dorn',{timeout:20000});
  expect(await history()).toEqual([]);
  await select('venn');
  await inspect();
  await page.getByTestId('ground-station-use').click();
  await expect(page.getByTestId('ground-current-notice')).toContainText('Archivo procesado',{timeout:20000});
  await expect.poll(async()=> (await history()).length).toBe(2);
  const actions=await history();
  expect(actions[0]).toMatchObject({type:'record',public:false,witnesses:['venn']});
  await page.reload();
  await expect(board).toBeVisible();
  expect(await history()).toEqual(actions);
  await select('venn');
  await inspect();
  await page.getByTestId('ground-station-use').click();
  await expect(page.getByTestId('ground-current-notice')).toContainText('Archivo no disponible');
  expect(await history()).toEqual(actions);
 });
}
});
