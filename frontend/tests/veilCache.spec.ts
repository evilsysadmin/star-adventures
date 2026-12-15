import {expect,test,type Page} from '@playwright/test';
import {orderGroundOfficer as order} from './fixtures/browserStartProfiles';

// A stealth run: Venn slips along the north side to the far room, detects
// the Veil cache by sight, opens it without any contact and brings its
// devices home unidentified.
test.use({storageState:{cookies:[],origins:[]}});

const cacheJournal=(page:Page)=>page.evaluate(()=>
 JSON.parse(localStorage.getItem('shadowops.star-adventures.ground-cache.v1')||'null'));

for(const [width,height] of [[390,844],[1280,850]] as const)
test('Venn finds and empties the Veil cache unseen, then banks it at '+width,async({page})=>{
 test.setTimeout(180_000);
 await page.setViewportSize({width,height});
 await page.goto('/');
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 await page.getByTestId('captain-transport').click();
 await page.getByTestId('transport-confirm').click();
 const board=page.getByTestId('ground-squad-board');
 await expect(board).toBeVisible();
 const cache=page.getByTestId('ground-cache-veil-cache');
 // Short stops (the phone camera follows Venn), each outside both contacts'
 // view cone (Aegis faces west, Velo north) and hearing. Contact is only
 // checked where an order leaves the officer.
 for(const [x,y] of [[7,4],[10,5],[11,6],[13,5],[13,4],[13,3],[13,2]] as const)
  await order(page,'venn',x,y);
 await expect(cache).toHaveCount(0);
 // From the doorway the room is in sight: a scientist notices the cache.
 await order(page,'venn',13,1);
 await expect(page.getByTestId('ground-current-notice')).toContainText('Venn detecta un alijo oculto: Alijo de Velo');
 await expect(cache).toBeVisible();
 await expect(page.getByTestId('ground-combat-hud')).toHaveCount(0);
 await order(page,'venn',15,1);
 await page.screenshot({path:'test-results/veil-cache-found-'+width+'.png'});
 // Opening it is a click on its cell, then an explicit order.
 await page.getByTestId('ground-squad-board').locator('polygon[data-cell-id="16,1"]').click({force:true});
 const hud=page.getByTestId('ground-cache-hud');
 await expect(hud).toContainText('Alijo detectado · Venn');
 await expect(hud).toContainText('Equipo sin identificar');
 await page.screenshot({path:'test-results/veil-cache-open-'+width+'.png'});
 await page.getByTestId('ground-loot-take-all').click();
 await expect(hud).toContainText('No queda equipo recuperable');
 expect((await cacheJournal(page)).entries.map((e:{type:string;item?:string})=>e.item??e.type))
  .toEqual(['detect','k47:veil-cache:sensor-jammer','k47:veil-cache:access-datapad']);
 // F5 keeps the find and the empty cache.
 await page.reload();
 await expect(cache).toBeVisible({timeout:25_000});
 await expect(page.getByTestId('ground-current-notice')).not.toContainText('detecta');
 // Dorn, who stayed by the pad, calls the transport for the whole team.
 await page.getByTestId('ground-select-dorn').click();
 await expect(page.getByTestId('ground-select-dorn')).toHaveAttribute('aria-pressed','true');
 await page.waitForTimeout(300);
 const face=page.getByTestId('ground-waypoint-metal-face-beam-out');
 const f=(await face.boundingBox())!,b=(await board.boundingBox())!;
 await board.click({position:{x:f.x+f.width/2-b.x,y:f.y+f.height/2-b.y}});
 await page.getByTestId('ground-station-use').click();
 const confirm=page.getByTestId('transport-confirm');
 await expect(confirm).toHaveText('Volver al puente',{timeout:20_000});
 await confirm.click();
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 // Banked unidentified; the landing's journal is gone with the landing.
 await expect(page.getByTestId('mission-open-cargo')).toHaveText('Bodega (2)');
 expect(await cacheJournal(page)).toBeNull();
 await page.getByTestId('mission-open-cargo').click();
 await expect(page.getByTestId('ship-cargo-item-k47:veil-cache:sensor-jammer')).toContainText('Recuperado por Nara Venn');
 await page.screenshot({path:'test-results/veil-cache-hold-'+width+'.png'});
});
