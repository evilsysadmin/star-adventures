import {expect,test} from '@playwright/test';
import {enablePrototypeViews,freshCaptainStorageState} from './fixtures/browserStartProfiles';

// Recovered technology must be findable and useful aboard: the return from
// the surface announces it, a qualified officer identifies it, and F5 keeps it.
test.use({storageState:freshCaptainStorageState()});
const comms='k47:veil:encrypted-comms',jammer='k47:veil:sensor-jammer';

for(const width of [390,1280]){
 test('recovered gear is announced on return, identified by specialists and kept after F5 '+width,async({page})=>{
  test.setTimeout(120_000);
  await page.setViewportSize({width,height:850});
  await page.goto('/');
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  await expect(page.getByTestId('mission-open-cargo')).toHaveCount(0);
  await page.getByTestId('captain-transport').click();
  await page.getByTestId('transport-confirm').click();
  await expect(page.getByTestId('ground-squad-board')).toBeVisible();
  // A valid resolved encounter, with two devices recovered during the fight.
  await page.evaluate(([comms,jammer])=>localStorage.setItem('shadowops.star-adventures.ground-combat.v1',JSON.stringify({
    version:1,resolved:'victory',
    start:[{id:'venn',x:10,y:4},{id:'dorn',x:13,y:8},{id:'mira',x:7,y:4}],
    journal:[{type:'fire',officer:'dorn',hostile:'veil'},
      {type:'loot',officer:'dorn',hostile:'veil',item:comms},{type:'loot',officer:'dorn',hostile:'veil',item:jammer},
      {type:'fire',officer:'venn',hostile:'aegis'},{type:'fire',officer:'venn',hostile:'aegis'}],
  })),[comms,jammer]);
  await page.reload();
  await expect(page.getByTestId('ground-squad-board')).toBeVisible({timeout:25_000});
  // Existing canonical walk back to the pad and whole-team confirmation.
  await enablePrototypeViews(page);
  await page.getByTestId('ground-squad-toggle').click();
  for(const action of ['forward','forward','right','right','forward','forward','use'])
    await page.getByTestId('explore-'+action).click();
  await page.getByTestId('transport-confirm').click();
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});

  const announce=page.getByTestId('mission-open-cargo');
  await expect(announce).toHaveText('Bodega (2)');
  // Fully visible beside the mission order, not clipped by the transmission.
  const card=(await page.getByTestId('mission-transmission').boundingBox())!,hint=(await announce.boundingBox())!;
  expect(hint.y+hint.height).toBeLessThanOrEqual(card.y+card.height);
  expect(hint.x+hint.width).toBeLessThanOrEqual(card.x+card.width);
  const order=page.getByTestId('mission-prepare-team');
  expect(hint.y).toBe((await order.boundingBox())!.y);
  // Wider fallback fonts (as on CI) must not push it to a second row either.
  const wide=await page.addStyleTag({content:'.mission-bridge-actions button{letter-spacing:.06em!important}'});
  const [a,b]=[(await order.boundingBox())!,(await announce.boundingBox())!];
  expect(Math.abs(a.y+a.height/2-b.y-b.height/2)).toBeLessThanOrEqual(1);
  expect(b.x+b.width).toBeLessThanOrEqual(card.x+card.width);
  await wide.evaluate(node=>(node as Element).remove());
  await page.screenshot({path:'test-results/ship-cargo-announce-'+width+'.png'});
  await announce.click();
  const panel=page.getByTestId('ship-cargo');
  await expect(panel).toBeInViewport();
  await expect(panel).toBeFocused();
  // Unknown technology reveals the specialty it needs, never what it is.
  await expect(page.getByTestId('ship-cargo-item-'+comms)).toContainText('Requiere Ciencia 4/5');
  await expect(page.getByTestId('ship-cargo-item-'+jammer)).toContainText('Requiere Ingeniería 4/5');
  await expect(panel).not.toContainText(/Comunicador|Inhibidor/);
  await page.screenshot({path:'test-results/ship-cargo-unknown-'+width+'.png'});

  const analyse=page.getByTestId('ship-cargo-analyse-'+comms);
  await expect(analyse).toContainText('Nara Venn');
  expect((await analyse.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await analyse.click();
  await expect(page.getByTestId('ship-cargo-item-'+comms)).toContainText('Comunicador cifrado');
  await expect(page.getByTestId('ship-cargo-item-'+comms)).toContainText('Recuperado por Kael Dorn');
  await expect(page.getByTestId('ship-cargo-count')).toHaveText('1 SIN IDENTIFICAR');

  // A full browser store must not pretend the second analysis happened.
  await page.evaluate(()=>{
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(key==='shadowops.star-adventures.ship-research.v1'&&sessionStorage.getItem('fail-lab')==='yes')
        throw new DOMException('Test quota failure','QuotaExceededError');
      original.call(this,key,value);
    };
    sessionStorage.setItem('fail-lab','yes');
  });
  await page.getByTestId('ship-cargo-analyse-'+jammer).click();
  await expect(page.getByTestId('ship-cargo-notice')).toContainText('No se ha podido guardar');
  await expect(page.getByTestId('ship-cargo-item-'+jammer)).toHaveAttribute('data-identified','false');
  await page.evaluate(()=>sessionStorage.removeItem('fail-lab'));
  await page.getByTestId('ship-cargo-analyse-'+jammer).click();
  await expect(page.getByTestId('ship-cargo-item-'+jammer)).toContainText('Inhibidor de sensores');
  await expect(page.getByTestId('ship-cargo-count')).toHaveText('TODO IDENTIFICADO');
  await expect(page.getByTestId('ship-cargo-effect-sensor-jammer')).toContainText('pegado a ellos');
  await page.screenshot({path:'test-results/ship-cargo-identified-'+width+'.png'});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);

  await page.reload();
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  await expect(announce).toHaveCount(0);
  await page.getByTestId('game-journal-toggle').click();
  await expect(page.getByTestId('ship-cargo-item-'+comms)).toContainText('Análisis de Nara Venn');
  await expect(page.getByTestId('ship-cargo-item-'+jammer)).toContainText('Análisis de Tao Rhee');
  // Both devices are offered to the next team, and say what they do.
  await page.getByTestId('game-journal-close').click();
  await page.getByTestId('captain-transport').click();
  await expect(page.getByTestId('transport-gear').locator('li')).toHaveCount(2);
 });
}
