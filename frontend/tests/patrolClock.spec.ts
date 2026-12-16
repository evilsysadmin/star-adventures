import {expect,test,type Page} from '@playwright/test';
import {orderGroundOfficer as order} from './fixtures/browserStartProfiles';

// Patrols (decided 2026-12-15): every accepted order is one beat. Aegis holds
// its post for four beats, then walks north and back; the map shows its next
// step, and the team can time a crossing of the corridor it watches.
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
  await order(page,'venn',7,4);
  await order(page,'venn',10,5);
  // Beat 2: at its post, watching the corridor; it holds after the next order.
  const aegis=page.getByTestId('ground-hostile-aegis');
  await expect(aegis).toHaveAttribute('data-grid-y','3');
  await expect(next).toHaveAttribute('data-cell','11,3');
  await expect(next).toHaveAttribute('data-heading','W');
  const watch=page.getByTestId('ground-hostile-watch-aegis');
  expect(((await watch.getAttribute('data-cells'))??'').split(' ')).toContain('10,4');
  // Beat 3: still at its post, but the map says it walks north next.
  // (Venn waits beside its post, out of its cone and beyond its hearing.)
  await order(page,'venn',11,5);
  expect(await pose(page)).toBe('11,3,W');
  await expect(next).toHaveAttribute('data-cell','11,2');
  await expect(next).toHaveAttribute('data-heading','N');
  await expect(next).toBeInViewport();
  await page.screenshot({path:'test-results/patrol-next-step-'+width+'.png'});
  // Beat 4: it walked north out of the team's sight; Venn's scanner still
  // reads it through the wall, and its cone now looks north, off the corridor.
  await order(page,'venn',10,5);
  await expect(aegis).toHaveAttribute('data-sensed','true');
  expect(await pose(page)).toBe('11,2,N');
  expect(((await watch.getAttribute('data-cells'))??'').split(' ')).not.toContain('10,4');
  // 10,4 was in its view cone at the post: now Venn slips into the corridor.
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
test('the team holds position while a patrol in sight walks on at '+width,async({page})=>{
  test.setTimeout(120_000);
  await land(page,width,height);
  const wait=page.getByTestId('ground-wait');
  // No patrol in sight at the landing: no such order.
  await expect(wait).toHaveCount(0);
  await order(page,'venn',7,4);
  await order(page,'venn',10,5);
  // Aegis in sight: holding position is offered, and it is a real beat.
  await expect(wait).toBeVisible();
  // The touch dock keeps every order on one row with the extra button.
  const rows=await page.getByTestId('ground-select-all').locator('xpath=..').locator('button')
    .evaluateAll(buttons=>new Set(buttons.map(button=>Math.round(button.getBoundingClientRect().top))).size);
  expect(rows).toBe(1);
  await page.screenshot({path:'test-results/patrol-wait-'+width+'.png'});
  await wait.click();
  await expect(page.getByTestId('ground-selection-status').or(page.getByTestId('ground-move-status')).first()).toBeVisible();
  expect(await pose(page)).toBe('11,3,W');
  await expect(page.getByTestId('ground-hostile-next-aegis')).toHaveAttribute('data-cell','11,2');
  await expect(page.getByTestId('ground-unit-venn')).toHaveAttribute('data-grid-x','10');
  expect(await page.evaluate(()=>localStorage.getItem('shadowops.star-adventures.patrol-beat.v1')))
    .toBe(JSON.stringify({version:1,beat:3}));
  // Once more: Aegis walks off north, out of sight; the scanner keeps the
  // reading, so the team can keep timing its round.
  await wait.click();
  const aegis=page.getByTestId('ground-hostile-aegis');
  await expect(aegis).toHaveAttribute('data-sensed','true');
  expect(await pose(page)).toBe('11,2,N');
  await expect(wait).toBeVisible();
  await expect(page.getByTestId('ground-combat-hud')).toHaveCount(0);
});
