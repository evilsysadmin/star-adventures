import {expect,test} from '@playwright/test';
import {completedRescueStorageState,extractOuterArray,freshCaptainStorageState} from './fixtures/browserStartProfiles';

// Mission 002: opened by the real rescue, played across two landings with
// different teams, and reported on the bridge from what was really decided.
const SAVE='shadowops.star-adventures.k47-wide-trial.motion.v1';

test.describe('before the rescue',()=>{
 test.use({storageState:freshCaptainStorageState()});
 test('the outer array is neither offered nor selectable',async({page})=>{
  test.setTimeout(60_000);
  await page.goto('/');
  await page.getByTestId('captain-transport').click({timeout:25_000});
  await expect(page.getByTestId('transport-confirm')).toBeVisible();
  await expect(page.getByTestId('transport-site-outer')).toHaveCount(0);
  await expect(page.getByTestId('outer-array-order')).toHaveCount(0);
  await page.getByTestId('transport-confirm').click();
  await expect(page.getByTestId('ground-squad-board')).toBeVisible();
 });
});

test.describe('after the rescue',()=>{
 test.use({storageState:completedRescueStorageState()});

 for(const [width,height] of [[390,844],[1280,800]] as const)
 test('order, landing site, two teams, extraction and report at '+width,async({page})=>{
  test.setTimeout(200_000);
  page.setDefaultTimeout(16_000);
  await page.setViewportSize({width,height});
  await page.goto('/');
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  const order=page.getByTestId('outer-array-order'),deploy=page.getByTestId('outer-array-deploy');
  await expect(order).toContainText('solo puede alimentar una cosa');
  // The next order is readable without scrolling its card.
  await expect(deploy).toBeInViewport({ratio:1});
  const card=(await page.getByTestId('mission-transmission').boundingBox())!,button=(await deploy.boundingBox())!;
  expect(button.y+button.height).toBeLessThanOrEqual(card.y+card.height);
  await page.screenshot({path:'test-results/outer-array-order-'+width+'.png'});

  // The rescue site stays reachable: the destination is the captain's choice.
  await page.getByTestId('captain-transport').click();
  await expect(page.getByTestId('transport-site-outer').locator('input')).toBeChecked();
  await page.screenshot({path:'test-results/outer-array-destination-'+width+'.png'});
  await page.getByTestId('transport-site-k47').click();
  await page.getByTestId('transport-decline').click();
  await deploy.click();
  await expect(page.getByTestId('transport-site-outer').locator('input')).toBeChecked();
  await page.getByTestId('transport-confirm').click();

  const panel=page.getByTestId('wide-mission-panel'),board=page.getByTestId('wide-squad-board');
  await expect(board).toBeVisible();
  if(width>700)await expect(panel).toContainText('Patios de carga');
  // The objectives panel never sits on top of the team it talks about.
  const clearOfPanel=async(ids:string[])=>{
   const top=(await panel.boundingBox())!;
   for(const id of ids)for(const part of ['art','name']){
    const body=(await page.getByTestId('wide-officer-'+part+'-'+id).boundingBox())!;
    expect(body.y>=top.y+top.height||body.x+body.width<=top.x,id+' '+part+' visible').toBe(true);
   }
  };
  await clearOfPanel(['venn','dorn','mira']);
  await page.screenshot({path:'test-results/outer-array-landing-'+width+'.png'});
  // Opening the panel on phones, where it is folded by default.
  const openPanel=async()=>{ if(width<700)await page.getByTestId('wide-mission-toggle').click(); };
  const walk=async(id:string,cell:string,sector:string)=>{
   await page.getByTestId('wide-select-'+id).click();
   await page.getByTestId('wide-sector-select').selectOption(sector);
   await board.locator('[data-wide-cell="'+cell+'"]').click({button:'right'});
   const officer=page.getByTestId('wide-officer-'+id);
   await expect(officer).toHaveAttribute('data-move-phase','moving');
   await expect(officer).toHaveAttribute('data-move-phase','idle',{timeout:40_000});
  };
  // Also at the edge of the map, where the camera has no ground left to show.
  await board.locator('[data-wide-cell="2,5"]').click({button:'right'});
  await expect(page.getByTestId('wide-officer-venn')).toHaveAttribute('data-world-x','2.000');
  await clearOfPanel(['venn']);
  await walk('venn','18,15','south-yard');
  await openPanel();
  await page.getByTestId('wide-power-life').click();
  await expect(panel).toHaveAttribute('data-wide-power-route','life-support');

  // Leaving is a decision: Esc and Cancel keep the team down there.
  await page.getByTestId('wide-extract').click();
  const dialog=page.getByTestId('wide-extract-dialog');
  await expect(dialog).toContainText('faltan las muestras');
  await page.screenshot({path:'test-results/outer-array-extract-'+width+'.png'});
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  // A refused save must not strand the progress: nobody is beamed up.
  await page.evaluate(key=>{
   const original=Storage.prototype.setItem;
   Object.assign(window,{allowSave:()=>{Storage.prototype.setItem=original;}});
   Storage.prototype.setItem=function(name,value){
    if(name===key)throw new DOMException('Test quota','QuotaExceededError');
    original.call(this,name,value);
   };
  },SAVE);
  await page.getByTestId('wide-extract').click();
  await page.getByTestId('wide-extract-confirm').click();
  await expect(page.getByTestId('wide-move-status')).toContainText('No se ha podido guardar');
  await expect(board).toBeVisible();
  await page.evaluate(()=>(window as Window&{allowSave?:()=>void}).allowSave!());
  await extractOuterArray(page);

  await expect(order).toHaveAttribute('data-progress','1');
  await expect(order).toContainText('El relé ya alimenta el soporte vital');
  // Another team finishes the job: the decision and the charted ground stay.
  await page.getByTestId('game-journal-toggle').click();
  await page.getByTestId('away-slot-0').selectOption('rhee');
  await page.keyboard.press('Escape');
  await expect(deploy).toContainText('Volver al array');
  await deploy.click();
  await page.getByTestId('transport-confirm').click();
  await expect(page.getByTestId('wide-officer-rhee')).toHaveAttribute('data-world-x','4.000');
  await expect(page.getByTestId('wide-officer-venn')).toHaveCount(0);
  await expect(panel).toHaveAttribute('data-wide-power-route','life-support');
  await expect(board.locator('[data-wide-fog-cell="18,15"]')).toHaveAttribute('data-fog-state','remembered');
  await page.reload();
  await expect(panel).toHaveAttribute('data-wide-power-route','life-support');
  await walk('rhee','27,13','remote-lab');
  await openPanel();
  await page.getByTestId('wide-lab-collect').click();
  await expect(panel).toHaveAttribute('data-wide-evidence','sealed');
  expect(JSON.parse((await page.evaluate(key=>localStorage.getItem(key),SAVE))!).mission.journal).toEqual([
   {code:'relay.life-support',officerId:'venn'},{code:'lab.sealed',officerId:'rhee'}]);
  await extractOuterArray(page);
  await expect(order).toContainText('tiene soporte vital de respaldo');
  await expect(deploy).toHaveCount(0);
  await page.reload();
  await expect(order).toHaveAttribute('data-progress','2',{timeout:25_000});

  // Starting over asks once, then both missions really begin again.
  const replay=page.getByTestId('mission-replay');
  await replay.click();
  await expect(replay).toContainText('Confirmar');
  await replay.click();
  await expect(order).toHaveCount(0);
  await expect(page.getByTestId('mission-phase')).toHaveText('TRANSMISIÓN ENTRANTE');
  expect(await page.evaluate(key=>localStorage.getItem(key),SAVE)).toBeNull();
 });
});
