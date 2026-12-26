import {expect,test,type Page} from '@playwright/test';
import {focusGroundOfficer,groundCell,orderGroundOfficer as order,waitGroundBeats} from './fixtures/browserStartProfiles';

// Postures (Away Team roadmap step 5, decided 2026-12-16): walking covers
// four cells a patrol beat, crouched two but nobody hears the team and it is
// seen at two cells, running eight but it is heard at three. On K-47 a
// crouched officer slips past Aegis at its post, where a walking one stops at
// 9,4; a running one is heard from its round. Heard, a contact is alerted
// (roadmap step 6, decided 2026-12-17): it walks to the noise, looks and
// walks back, and only seeing the team, or hearing it again, is a fight.
test.use({storageState:{cookies:[],origins:[]}});

async function land(page:Page,width:number,height:number){
  await page.setViewportSize({width,height});
  await page.goto('/');
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  await page.getByTestId('captain-transport').click({timeout:25_000});
  await page.getByTestId('transport-confirm').click();
  await expect(page.getByTestId('ground-squad-board').locator('polygon[data-cell-id]')).toHaveCount(216);
}
const beat=async(page:Page)=>JSON.parse((await page.evaluate(()=>
  localStorage.getItem('shadowops.star-adventures.patrol-beat.v1')))!).beat;
const clock=async(page:Page)=>JSON.parse((await page.evaluate(()=>
  localStorage.getItem('shadowops.star-adventures.patrol-beat.v1')))!);
// From 10,5 in beat 5, running for 13,5: Aegis on its round at 11,1 hears
// Venn at 11,4, and she stops there.
async function runPastAegis(page:Page){
  await focusGroundOfficer(page,'venn');
  await groundCell(page,13,5).click({force:true});
  await expect(page.getByTestId('ground-move-preview-label')).toContainText('1 turno');
  await groundCell(page,13,5).click({force:true});
  const venn=page.getByTestId('ground-unit-venn');
  await expect(venn).toHaveAttribute('data-grid-x','11',{timeout:20_000});
  await expect(venn).toHaveAttribute('data-grid-y','4');
  await expect(venn).toHaveAttribute('data-walk-phase','idle',{timeout:20_000});
}
const watched=async(page:Page)=>((await page.getByTestId('ground-hostile-watch-aegis')
  .getAttribute('data-cells'))??'').split(' ');

for(const [width,height] of [[1280,850],[390,844]] as const)
test('crouched, Venn slips past Aegis at its post; running, it hears her at '+width,async({page})=>{
  test.setTimeout(150_000);
  await land(page,width,height);
  const stance=page.getByTestId('ground-stance');
  const hud=page.getByTestId('ground-combat-hud');
  const notice=page.getByTestId('ground-current-notice');
  await expect(stance).toHaveAttribute('data-stance','walk');
  await expect(stance).toHaveText('Andar');
  // The dock keeps every order on one row with the posture in it.
  const rows=await page.getByTestId('ground-select-all').locator('xpath=..').locator('button')
    .evaluateAll(buttons=>new Set(buttons.map(button=>Math.round(button.getBoundingClientRect().top))).size);
  expect(rows).toBe(1);
  await order(page,'venn',7,4);
  expect(await beat(page)).toBe(2);
  // Crouched: free to take, no beat passes.
  await stance.click();
  await expect(stance).toHaveAttribute('data-stance','crawl');
  await expect(stance).toHaveText('Sigilo');
  await expect(notice).toContainText('El equipo avanza agachado: 2 casillas por turno; nadie lo oye y lo ven a 2.');
  expect(await beat(page)).toBe(2);
  // The plan says what the crawl costs: three cells, two beats. Walking,
  // this same order stops at 9,4 in Aegis's view.
  await focusGroundOfficer(page,'venn');
  await groundCell(page,9,5).click({force:true});
  const label=page.getByTestId('ground-move-preview-label');
  await expect(label).toContainText('Mover · 2 turnos');
  await expect(label).toHaveAttribute('data-beats','2');
  await page.screenshot({path:'test-results/stance-crawl-plan-'+width+'.png'});
  await groundCell(page,9,5).click({force:true});
  const venn=page.getByTestId('ground-unit-venn');
  await expect(venn).toHaveAttribute('data-grid-x','9',{timeout:20_000});
  await expect(venn).toHaveAttribute('data-grid-y','5');
  await expect(venn).toHaveAttribute('data-walk-phase','idle',{timeout:20_000});
  await expect(hud).toHaveCount(0);
  expect(await beat(page)).toBe(4);
  // Aegis walked north meanwhile; crouched, its cone hears nothing behind it.
  const aegis=page.getByTestId('ground-hostile-aegis');
  await expect(aegis).toHaveAttribute('data-grid-y','2');
  expect(await watched(page)).not.toContain('11,3');
  await page.screenshot({path:'test-results/stance-crawl-past-'+width+'.png'});
  // F5 keeps the posture with the team.
  await page.reload();
  await expect(venn).toHaveAttribute('data-grid-x','9',{timeout:25_000});
  await expect(stance).toHaveAttribute('data-stance','crawl');
  // Running is loud: the map shows how far it carries, round the corner too.
  await stance.click();
  await expect(stance).toHaveAttribute('data-stance','run');
  await expect(notice).toContainText('El equipo avanza corriendo: 8 casillas por turno; lo oyen a 3 casillas');
  expect(await watched(page)).toEqual(expect.arrayContaining(['11,3','11,4','10,4']));
  await order(page,'venn',10,5);
  expect(await beat(page)).toBe(5);
  // Aegis, on its round at 11,1, hears Venn running past at 11,4: she stops
  // there, and it is alerted rather than fighting (roadmap step 6).
  await runPastAegis(page);
  await expect(hud).toHaveCount(0);
  await expect(aegis).toHaveAttribute('data-alerted','true');
  await expect(aegis).toContainText('Aegis · alerta');
  await expect(notice).toContainText('Venn se detiene en 11:4: Aegis ha oído algo y va a investigar.');
  expect(await clock(page)).toEqual({version:1,beat:5,alerts:[{hostile:'aegis',beat:5,x:11,y:4}]});
  await page.screenshot({path:'test-results/stance-run-heard-'+width+'.png'});
  // F5 keeps the alert with the clock.
  await page.reload();
  await expect(aegis).toHaveAttribute('data-alerted','true',{timeout:25_000});
  // Aegis comes to look where it heard her: Venn crouches and slips east to
  // 13,4 in this same beat, out of its way.
  await stance.click();
  await stance.click();
  await expect(stance).toHaveAttribute('data-stance','crawl');
  await order(page,'venn',13,4);
  await expect(aegis).toHaveAttribute('data-grid-y','2');
  await expect(aegis).toHaveAttribute('data-heading','S');
  await expect(aegis).toHaveAttribute('data-alerted','true');
  await expect(hud).toHaveCount(0);
  expect(await beat(page)).toBe(6);
  await page.screenshot({path:'test-results/stance-alert-watch-'+width+'.png'});
  // It walks on to 11,3, beside where it heard her, and looks south.
  await waitGroundBeats(page,1);
  await expect(aegis).toHaveAttribute('data-grid-y','3');
  await expect(aegis).toHaveAttribute('data-heading','S');
  await expect(hud).toHaveCount(0);
  // Finding nobody, it walks back and takes up its round again.
  await waitGroundBeats(page,5);
  await expect(aegis).toHaveAttribute('data-grid-y','2');
  await expect(aegis).not.toHaveAttribute('data-alerted','true');
  await expect(hud).toHaveCount(0);
  expect(await beat(page)).toBe(12);
});

test('alerted, Aegis sees whoever stays where it heard the noise',async({page})=>{
  test.setTimeout(120_000);
  await land(page,1280,850);
  const stance=page.getByTestId('ground-stance');
  const hud=page.getByTestId('ground-combat-hud');
  await order(page,'venn',7,4);
  await stance.click();
  await order(page,'venn',9,5);
  await stance.click();
  await expect(stance).toHaveAttribute('data-stance','run');
  await order(page,'venn',10,5);
  await runPastAegis(page);
  await expect(page.getByTestId('ground-hostile-aegis')).toHaveAttribute('data-alerted','true');
  // Venn holds at 11,4 on her feet (still running, Aegis would hear her
  // again at once): coming to look, it sees her.
  await stance.click();
  await expect(stance).toHaveAttribute('data-stance','walk');
  await waitGroundBeats(page,1);
  await expect(hud).toHaveAttribute('data-phase','squad',{timeout:20_000});
  const record=JSON.parse((await page.evaluate(()=>
    localStorage.getItem('shadowops.star-adventures.ground-combat.v1')))!);
  expect(record.start).toContainEqual({id:'venn',x:11,y:4});
  expect(record.beat).toBe(6);
  expect(record.alerts).toEqual([{hostile:'aegis',beat:5,x:11,y:4}]);
  // The encounter starts where it had come to, facing her.
  const aegis=page.getByTestId('ground-hostile-aegis');
  await expect(aegis).toHaveAttribute('data-grid-y','2');
  await expect(aegis).toHaveAttribute('data-heading','S');
  await expect(aegis).not.toHaveAttribute('data-alerted','true');
  // In an encounter the posture is no order.
  await expect(stance).toHaveCount(0);
  await page.screenshot({path:'test-results/stance-alert-seen-1280.png'});
});
