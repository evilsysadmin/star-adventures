import {expect,test,type Page} from '@playwright/test';
import {orderGroundOfficer as order,waitGroundBeats} from './fixtures/browserStartProfiles';

// Patrols (decided 2026-12-15): Aegis holds its post for four beats, then
// walks north and back; the map shows its next step, and the team can time a
// crossing of the corridor it watches. An order takes one beat for every four
// cells its longest walk covers (roadmap step 5, decided 2026-12-16).
test.use({storageState:{cookies:[],origins:[]}});

async function land(page:Page,width:number,height:number){
  await page.setViewportSize({width,height});
  await page.goto('/');
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  await page.getByTestId('captain-transport').click({timeout:25_000});
  await page.getByTestId('transport-confirm').click();
  await expect(page.getByTestId('ground-squad-board').locator('polygon[data-cell-id]')).toHaveCount(216);
}
const pose=async(page:Page)=>{
  const aegis=page.getByTestId('ground-hostile-aegis');
  return [await aegis.getAttribute('data-grid-x'),await aegis.getAttribute('data-grid-y'),
    await aegis.getAttribute('data-heading')].join();
};

for(const [width,height] of [[1280,850],[390,844]] as const)
test('Aegis walks its round and the team slips through the gap at '+width,async({page})=>{
  test.setTimeout(150_000);
  await land(page,width,height);
  const hud=page.getByTestId('ground-combat-hud');
  const next=page.getByTestId('ground-hostile-next-aegis');
  // Eight cells to 7,4: the walk takes two beats.
  await order(page,'venn',7,4);
  const beat=async()=>JSON.parse((await page.evaluate(()=>
    localStorage.getItem('shadowops.star-adventures.patrol-beat.v1')))!).beat;
  expect(await beat()).toBe(2);
  // 8,4: out of its cone and hearing; Venn's scanner reads the sentry.
  await order(page,'venn',8,4);
  expect(await beat()).toBe(3);
  // Beat 3: at its post, watching the corridor, and the map says it walks
  // north next.
  const watch=page.getByTestId('ground-hostile-watch-aegis');
  expect(((await watch.getAttribute('data-cells'))??'').split(' ')).toContain('10,4');
  expect(await pose(page)).toBe('11,3,W');
  await expect(next).toHaveAttribute('data-cell','11,2');
  await expect(next).toHaveAttribute('data-heading','N');
  await page.screenshot({path:'test-results/patrol-next-step-'+width+'.png'});
  // Beat 4: it walked north; its cone looks north, off the corridor.
  await waitGroundBeats(page,1);
  expect(await pose(page)).toBe('11,2,N');
  expect(((await watch.getAttribute('data-cells'))??'').split(' ')).not.toContain('10,4');
  // 9,4 and 10,4 were in its view cone at the post: now Venn slips through.
  await order(page,'venn',10,4);
  await expect(hud).toHaveCount(0);
  // F5 keeps the patrol clock, not only the team.
  await page.reload();
  await expect(page.getByTestId('ground-unit-venn')).toHaveAttribute('data-grid-x','10',{timeout:25_000});
  expect(await page.evaluate(()=>localStorage.getItem('shadowops.star-adventures.patrol-beat.v1')))
    .toBe(JSON.stringify({version:1,beat:5}));
  await expect(hud).toHaveCount(0);
  // One step too many: Aegis comes back south and finds Venn at 11,4.
  await order(page,'venn',11,4);
  await expect(hud).toHaveAttribute('data-phase','squad');
  expect(await pose(page)).toBe('11,2,S');
  const record=JSON.parse((await page.evaluate(()=>
    localStorage.getItem('shadowops.star-adventures.ground-combat.v1')))!);
  expect(record.beat).toBe(6);
  await page.screenshot({path:'test-results/patrol-found-'+width+'.png'});
  // The encounter replays from those poses after F5.
  await page.reload();
  await expect(hud).toHaveAttribute('data-phase','squad',{timeout:25_000});
  expect(await pose(page)).toBe('11,2,S');
});

for(const [width,height] of [[1280,850],[390,844]] as const)
test('a walk stops where Aegis first sees the team at '+width,async({page})=>{
  test.setTimeout(120_000);
  await land(page,width,height);
  await order(page,'venn',7,4);
  // Ordered to 10,5 while Aegis holds its post: the route crosses its view
  // at 9,4, and Venn stops there; the encounter starts from that cell.
  const venn=page.getByTestId('ground-unit-venn');
  await page.getByTestId('ground-select-venn').click();
  const target=page.getByTestId('ground-squad-board').locator('polygon[data-cell-id="10,5"]');
  await target.click({force:true});
  await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview-mode','planned');
  await target.click({force:true});
  await expect(page.getByTestId('ground-combat-hud')).toHaveAttribute('data-phase','squad',{timeout:20_000});
  await expect(venn).toHaveAttribute('data-grid-x','9');
  await expect(venn).toHaveAttribute('data-grid-y','4');
  // The order notice says where the walk really ended.
  await expect(page.getByText('Nara Venn se detiene en 9:4: un contacto la ha detectado.').first()).toBeVisible();
  const record=JSON.parse((await page.evaluate(()=>
    localStorage.getItem('shadowops.star-adventures.ground-combat.v1')))!);
  expect(record.start).toContainEqual({id:'venn',x:9,y:4});
  // Venn reached 7,4 in two beats and 9,4 in the third.
  expect(record.beat).toBe(2);
  await page.screenshot({path:'test-results/walk-halted-'+width+'.png'});
  // F5: the squad journal holds the stop, not the ordered destination.
  await page.reload();
  await expect(page.getByTestId('ground-combat-hud')).toHaveAttribute('data-phase','squad',{timeout:25_000});
  await expect(venn).toHaveAttribute('data-grid-x','9');
});

for(const [width,height] of [[1280,850],[390,844]] as const)
test('the team holds position while a patrol in sight walks on at '+width,async({page})=>{
  test.setTimeout(120_000);
  await land(page,width,height);
  const wait=page.getByTestId('ground-wait');
  // No patrol in sight at the landing: no such order.
  await expect(wait).toHaveCount(0);
  await order(page,'venn',7,4);
  await expect(wait).toHaveCount(0);
  await order(page,'venn',8,4);
  // Aegis read by the scanner: holding position is offered, and it is a real beat.
  await expect(wait).toBeVisible();
  // The touch dock keeps every order on one row with the extra button.
  const rows=await page.getByTestId('ground-select-all').locator('xpath=..').locator('button')
    .evaluateAll(buttons=>new Set(buttons.map(button=>Math.round(button.getBoundingClientRect().top))).size);
  expect(rows).toBe(1);
  await page.screenshot({path:'test-results/patrol-wait-'+width+'.png'});
  expect(await pose(page)).toBe('11,3,W');
  await expect(page.getByTestId('ground-hostile-next-aegis')).toHaveAttribute('data-cell','11,2');
  expect(await page.evaluate(()=>localStorage.getItem('shadowops.star-adventures.patrol-beat.v1')))
    .toBe(JSON.stringify({version:1,beat:3}));
  // Holding is a beat: Aegis walks off north; the scanner keeps the reading,
  // so the team can keep timing its round.
  await wait.click();
  await expect(page.getByTestId('ground-unit-venn')).toHaveAttribute('data-grid-x','8');
  expect(await page.evaluate(()=>localStorage.getItem('shadowops.star-adventures.patrol-beat.v1')))
    .toBe(JSON.stringify({version:1,beat:4}));
  await expect(page.getByTestId('ground-hostile-aegis')).toHaveAttribute('data-sensed','true');
  expect(await pose(page)).toBe('11,2,N');
  await expect(wait).toBeVisible();
  await expect(page.getByTestId('ground-combat-hud')).toHaveCount(0);
});
