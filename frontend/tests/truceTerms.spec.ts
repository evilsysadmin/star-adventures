import {expect,test,type Page} from '@playwright/test';
import {orderGroundOfficer as order} from './fixtures/browserStartProfiles';

// A ceasefire is a real alternative to fighting for the Veil agent's gear:
// its negotiator may demand one device, once, without searching anybody.
test.use({storageState:{cookies:[],origins:[]}});

const terms=(page:Page)=>page.evaluate(()=>{
 const raw=JSON.parse(localStorage.getItem('shadowops.star-adventures.ground-combat.v1')||'{}');
 return {resolved:raw.resolved,salvage:raw.salvage??[]};
});

for(const [width,height] of [[390,844],[1280,850]] as const)
test('the negotiator demands the Veil credentials as the price of a ceasefire at '+width,async({page})=>{
 test.setTimeout(150_000);
 await page.setViewportSize({width,height});
 await page.goto('/');
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 await page.getByTestId('captain-transport').click();
 await page.getByTestId('transport-confirm').click();
 const hud=page.getByTestId('ground-combat-hud');
 await order(page,'venn',7,4);
 await order(page,'venn',10,5);
 await order(page,'dorn',8,4);
 await order(page,'venn',10,4);
 await expect(hud).toHaveAttribute('data-phase','squad');
 // Venn steps out of the doorway; Dorn closes in to negotiate.
 await order(page,'venn',11,6);
 await order(page,'dorn',10,3);
 await page.getByTestId('ground-combat-parley').click();
 await expect(hud).toHaveCount(0,{timeout:10_000});
 const panel=page.getByTestId('ground-truce-terms');
 await expect(panel).toContainText('Agente Velo');
 await expect(panel).toContainText('Dorn puede exigir un dispositivo');
 // Aegis keeps its weapons: only the agent's three devices are on the table.
 await expect(panel.getByRole('button',{name:/^Exigir/})).toHaveCount(3);
 await page.screenshot({path:'test-results/truce-terms-'+width+'.png'});
 // Closing defers the decision; F5 offers the same terms again.
 await page.getByTestId('ground-truce-close').click();
 await expect(panel).toHaveCount(0);
 await page.reload();
 await expect(panel).toBeVisible({timeout:25_000});
 expect((await terms(page)).salvage).toEqual([]);
 await page.getByTestId('ground-truce-demand-access-datapad').click();
 await expect(page.getByTestId('ground-current-notice')).toContainText('Agente Velo entrega sus credenciales de acceso a Dorn');
 await expect(panel).toHaveCount(0);
 expect(await terms(page)).toEqual({resolved:'truce',salvage:[
  {officer:'dorn',hostile:'veil',item:'k47:veil:access-datapad',terms:true}]});
 // One demand only, kept after F5; exploration continues.
 await page.reload();
 await expect(page.getByTestId('ground-unit-dorn')).toHaveAttribute('data-grid-x','10',{timeout:25_000});
 await expect(panel).toHaveCount(0);
 expect((await terms(page)).salvage).toHaveLength(1);
 await order(page,'venn',11,4);
});
