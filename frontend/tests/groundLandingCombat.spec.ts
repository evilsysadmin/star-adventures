import {expect,test,type Page} from '@playwright/test';
import {enablePrototypeViews} from './fixtures/browserStartProfiles';

// In-place combat on the K-47 landing map: walking into contact pauses
// exploration where the officers really stand; fire, the enemy turn, F5 and
// a ceasefire all run on the same board, then exploration resumes in place.
test.use({storageState:{cookies:[],origins:[]}});

async function land(page:Page,width:number,height:number){
  await page.setViewportSize({width,height});
  await page.goto('/');
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  await page.getByTestId('captain-transport').click({timeout:25_000});
  await page.getByTestId('transport-confirm').click();
  await expect(page.getByTestId('ground-squad-board').locator('polygon[data-cell-id]')).toHaveCount(216);
}
const cell=(page:Page,x:number,y:number)=>
  page.getByTestId('ground-squad-board').locator('polygon[data-cell-id="'+x+','+y+'"]');
async function order(page:Page,officer:string,x:number,y:number){
  await page.getByTestId('ground-select-'+officer).click();
  await expect(page.getByTestId('ground-select-'+officer)).toHaveAttribute('aria-pressed','true');
  // The phone camera re-centres on the new selection: let it settle first.
  const board=page.getByTestId('ground-squad-board');
  let pan=await board.getAttribute('data-camera-pan');
  await expect.poll(async()=>{
    await page.waitForTimeout(250);
    const now=await board.getAttribute('data-camera-pan');
    const settled=now===pan;pan=now;return settled;
  },{timeout:10_000}).toBe(true);
  const unit=page.getByTestId('ground-unit-'+officer);
  await cell(page,x,y).click({force:true});
  await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview-mode','planned');
  await cell(page,x,y).click({force:true});
  await expect(unit).toHaveAttribute('data-grid-x',String(x),{timeout:20_000});
  await expect(unit).toHaveAttribute('data-grid-y',String(y));
  await expect(unit).toHaveAttribute('data-walk-phase','idle',{timeout:20_000});
}

for(const [width,height] of [[1280,850],[390,844]] as const)
test('contact starts turn-based combat in place; ceasefire returns to exploration at '+width,async({page})=>{
  test.setTimeout(180_000);
  await land(page,width,height);
  const hud=page.getByTestId('ground-combat-hud');
  await order(page,'venn',7,4);
  await order(page,'venn',9,4);
  await order(page,'dorn',8,4);
  await expect(hud).toHaveCount(0);
  // The contact alert (its first note) sounds exactly once, when it happens.
  await page.evaluate(()=>{
    const alerts:number[]=[];Object.assign(window,{alerts});
    const set=AudioParam.prototype.setValueAtTime;
    AudioParam.prototype.setValueAtTime=function(value,at){
      if(value===392)alerts.push(at);return set.call(this,value,at);};
  });
  const alerts=()=>page.evaluate(()=>(window as unknown as {alerts:number[]}).alerts.length);
  // Two cells from the raider, in sight: the squad stops and combat begins.
  await order(page,'venn',10,4);
  expect(await alerts()).toBe(2); // the alert repeats its figure once
  await expect(hud).toHaveAttribute('data-phase','squad');
  await expect(hud).toHaveAttribute('data-round','1');
  await expect(page.getByTestId('ground-combat-officer-venn')).toHaveAttribute('data-ap','3');
  await expect(page.getByTestId('ground-unit-dorn')).toHaveAttribute('data-grid-x','8');
  const aegis=page.getByTestId('ground-hostile-aegis');
  await expect(aegis).toHaveAttribute('data-hp','2');
  // Plan the shot, read its exact effect, then fire.
  await page.getByTestId('ground-select-venn').click();
  await cell(page,11,3).click({force:true});
  await expect(page.getByTestId('ground-move-status')).toContainText('Disparo de Venn a Incursor Aegis: −1 (PV 1)');
  await cell(page,11,3).click({force:true});
  await expect(aegis).toHaveAttribute('data-hp','1');
  const shot=page.getByTestId('ground-shot-effect');
  await expect(shot).toHaveAttribute('data-shooter','venn');
  await expect(shot).toHaveAttribute('data-target','aegis');
  await expect(shot).toHaveAttribute('data-lethal','false');
  await expect(shot.getByTestId('ground-shot-tracer')).toHaveCount(1);
  await expect(shot).toHaveCSS('pointer-events','none');
  await expect(page.getByTestId('ground-combat-officer-venn')).toHaveAttribute('data-ap','2');
  // Venn cannot negotiate; the order is offered but unavailable.
  await expect(page.getByTestId('ground-combat-parley')).toBeDisabled();
  await page.screenshot({path:'test-results/ground-combat-contact-'+width+'.png'});
  // F5 resumes the same encounter from its journal.
  await page.reload();
  await expect(hud).toHaveAttribute('data-round','1',{timeout:25_000});
  await expect(page.getByTestId('ground-shot-effect')).toHaveCount(0);
  await expect(aegis).toHaveAttribute('data-hp','1');
  await expect(page.getByTestId('ground-combat-officer-venn')).toHaveAttribute('data-ap','2');
  // Enemy turn: both contacts have Venn in range and sight (deterministic).
  await page.getByTestId('ground-combat-end-turn').click();
  await expect(hud).toHaveAttribute('data-round','2');
  await expect(page.getByTestId('ground-combat-officer-venn')).toHaveAttribute('data-hp','1');
  await expect(page.getByTestId('ground-combat-officer-dorn')).toHaveAttribute('data-hp','3');
  await expect(page.getByTestId('ground-combat-log')).toContainText('dispara a Venn');
  // Venn falls back out of the doorway; Dorn closes in and calls a ceasefire.
  await order(page,'venn',11,6);
  await expect(page.getByTestId('ground-combat-officer-venn')).toHaveAttribute('data-ap','2');
  await order(page,'dorn',10,3);
  await expect(page.getByTestId('ground-combat-officer-dorn')).toHaveAttribute('data-ap','2');
  await expect(page.getByTestId('ground-combat-parley')).toBeEnabled();
  await page.getByTestId('ground-combat-parley').click();
  await expect(page.getByTestId('ground-current-notice')).toContainText('Alto el fuego.');
  await expect(page.getByTestId('ground-combat-finish')).toHaveCount(0);
  await expect(page.getByTestId('ground-combat-officer-dorn')).toHaveCount(0,{timeout:10_000});
  await expect(hud).toHaveCount(0);
  await expect(page.getByTestId('ground-move-preview')).toHaveCount(0);
  await expect(page.getByTestId('ground-unit-dorn')).toHaveAttribute('data-grid-x','10');
  await expect(page.getByTestId('ground-unit-dorn')).toHaveAttribute('data-grid-y','3');
  await expect(page.getByTestId('ground-unit-venn')).toHaveAttribute('data-grid-x','11');
  await expect(page.getByTestId('ground-unit-venn')).toHaveAttribute('data-grid-y','6');
  await page.screenshot({path:'test-results/ground-combat-truce-'+width+'.png'});
  await expect(aegis).toHaveCount(0);
  // Exploration resumes exactly where the encounter ended, also after F5.
  await page.reload();
  await expect(page.getByTestId('ground-unit-dorn')).toHaveAttribute('data-grid-x','10',{timeout:25_000});
  await expect(page.getByTestId('ground-unit-dorn')).toHaveAttribute('data-grid-y','3');
  await expect(page.getByTestId('ground-unit-venn')).toHaveAttribute('data-grid-x','11');
  await expect(page.getByTestId('ground-unit-venn')).toHaveAttribute('data-grid-y','6');
  await expect(hud).toHaveCount(0);
  await expect(aegis).toHaveCount(0);
  await order(page,'venn',11,3);
});

for(const [width,height] of [[1280,850],[390,844]] as const)
test('accepted lethal shot shows tracer and falling hostile without changing replay at '+width,async({page})=>{
  test.setTimeout(150_000);
  await land(page,width,height);
  await order(page,'venn',7,4);
  await order(page,'venn',9,4);
  await order(page,'venn',10,4);
  const aegis=page.getByTestId('ground-hostile-aegis');
  await expect(aegis).toHaveAttribute('data-hp','2');
  await cell(page,11,3).click({force:true});
  await expect(page.getByTestId('ground-shot-effect')).toHaveCount(0);
  await cell(page,11,3).click({force:true});
  await expect(aegis).toHaveAttribute('data-hp','1');
  await expect(page.getByTestId('ground-shot-effect')).toHaveCount(0,{timeout:10_000});
  await cell(page,11,3).click({force:true});
  await cell(page,11,3).click({force:true});
  const lethal=page.locator('[data-testid="ground-shot-effect"][data-lethal="true"]');
  await expect(lethal).toHaveCount(1);
  await expect(lethal.getByTestId('ground-shot-tracer')).toHaveCount(1);
  await expect(lethal.getByTestId('ground-shot-fallen')).toHaveCount(1);
  await expect(aegis).toHaveCount(0);
  await page.getByTestId('ground-squad-board').screenshot({path:'test-results/ground-lethal-shot-'+width+'.png',animations:'allow'});
  await expect(lethal).toHaveCount(0,{timeout:10_000});
  const body=page.getByTestId('ground-fallen-contact-aegis');
  await expect(body).toHaveCount(1);
  await expect(body).toHaveAttribute('data-grid-x','11');
  await expect(body).toHaveAttribute('data-grid-y','3');
  await expect(body).toHaveCSS('pointer-events','none');
  await page.getByTestId('ground-squad-board').screenshot({path:'test-results/ground-fallen-contact-'+width+'.png'});
  await page.reload();
  await expect(page.getByTestId('ground-combat-hud')).toHaveAttribute('data-phase','squad',{timeout:25_000});
  await expect(aegis).toHaveCount(0);
  await expect(page.getByTestId('ground-shot-effect')).toHaveCount(0);
  await expect(page.getByTestId('ground-combat-officer-venn')).toHaveAttribute('data-ap','1');
  await expect(body).toHaveCount(1);
  await expect(body).toHaveAttribute('data-grid-x','11');
  await expect(body).toHaveAttribute('data-grid-y','3');
  // The corpse is not a living contact or blocker: Venn can stand on it.
  await order(page,'venn',11,3);
  await expect(body).toHaveCount(1);
  // A fresh officer approaches with orders available.
  // Venn has no AP, so searching can never grant free equipment.
  await expect(page.getByTestId('ground-loot-open-aegis')).toBeVisible();
  await page.getByTestId('ground-loot-open-aegis').click();
  await expect(page.getByTestId('ground-loot-take-k47:aegis:energy-cell')).toBeDisabled();
  await page.getByTestId('ground-loot-close').click();
});

for(const [width,height] of [[1280,850],[390,844]] as const)
test('nearby officer searches a real body and keeps unique recovered gear at '+width,async({page})=>{
  test.setTimeout(180_000);
  await land(page,width,height);
  await expect(page.getByTestId('ground-loot-open-aegis')).toHaveCount(0);
  await order(page,'venn',7,4);
  await order(page,'venn',9,4);
  await order(page,'dorn',8,4);
  await order(page,'venn',10,4);
  // Keep the contact camera on Venn, whose firing journey is already
  // exercised at both viewport sizes. Dorn, not the shooter, gets the loot.
  const aegis=page.getByTestId('ground-hostile-aegis');
  await expect(aegis).toHaveAttribute('data-hp','2');
  await cell(page,11,3).click({force:true});
  await expect(page.getByTestId('ground-move-status')).toContainText('Disparo de Venn a Incursor Aegis');
  await cell(page,11,3).click({force:true});
  await expect(aegis).toHaveAttribute('data-hp','1');
  await expect(page.getByTestId('ground-shot-effect')).toHaveCount(0,{timeout:10_000});
  await cell(page,11,3).click({force:true});
  await expect(page.getByTestId('ground-move-status')).toContainText('Disparo de Venn a Incursor Aegis');
  await cell(page,11,3).click({force:true});
  await expect(aegis).toHaveCount(0);
  await expect(page.getByTestId('ground-fallen-contact-aegis')).toHaveCount(1,{timeout:10_000});
  await expect(page.getByTestId('ground-loot-open-aegis')).toHaveCount(0);
  if(width===390){
    // Exercise the real contextual movement action without relying on a
    // forced click at a cell which can be outside the portrait camera.
    await page.getByTestId('ground-select-dorn').click();
    await expect(page.getByTestId('ground-select-dorn')).toHaveAttribute('aria-pressed','true');
    await expect(page.getByTestId('ground-loot-open-aegis')).toHaveCount(0);
    await page.getByTestId('ground-loot-approach-aegis').click();
    await expect(page.getByTestId('ground-unit-dorn')).toHaveAttribute('data-walk-phase','idle',{timeout:20_000});
    const position=page.getByTestId('ground-unit-dorn');
    const x=Number(await position.getAttribute('data-grid-x')),y=Number(await position.getAttribute('data-grid-y'));
    expect(Math.abs(x-11)+Math.abs(y-3)).toBe(1);
    await expect(page.getByTestId('ground-combat-officer-dorn')).toHaveAttribute('data-ap','2');
  }else{
    await order(page,'dorn',10,3);
  }
  await page.getByTestId('ground-loot-open-aegis').click();
  const panel=page.getByTestId('ground-loot-panel');
  const item=page.getByTestId('ground-loot-take-k47:aegis:energy-cell');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('Incursor Aegis');
  await expect(item).toBeEnabled();
  await page.screenshot({path:'test-results/ground-loot-panel-'+width+'.png'});
  await item.click();
  await expect(item).toHaveCount(0);
  await expect(page.getByTestId('ground-loot-carried')).toContainText('Célula energética');
  await expect(page.getByTestId('ground-combat-officer-dorn')).toHaveAttribute('data-ap','1');
  const carbine=page.getByTestId('ground-loot-take-k47:aegis:pulse-carbine');
  await carbine.click();
  await expect(carbine).toHaveCount(0);
  await expect(page.getByTestId('ground-loot-carried')).toContainText('Carabina de pulsos');
  await expect(page.getByTestId('ground-combat-officer-dorn')).toHaveAttribute('data-ap','0');
  await page.reload();
  await expect(page.getByTestId('ground-combat-hud')).toHaveAttribute('data-phase','squad',{timeout:25_000});
  await page.getByTestId('ground-select-dorn').click();
  await page.getByTestId('ground-loot-open-aegis').click();
  await expect(item).toHaveCount(0);
  await expect(page.getByTestId('ground-loot-carried')).toContainText('Célula energética');
  await expect(page.getByTestId('ground-loot-take-k47:aegis:field-medkit')).toBeDisabled();
  await expect(page.getByTestId('ground-loot-take-all')).toHaveCount(0);
  await page.getByTestId('ground-loot-close').click();
  await expect(panel).toHaveCount(0);
});

for(const [width,height] of [[1280,850],[390,844]] as const)
test('resolved encounter salvage uses exploration positions without AP and survives F5 at '+width,async({page})=>{
  test.setTimeout(180_000);
  await land(page,width,height);
  await order(page,'venn',7,4);
  await order(page,'venn',9,4);
  // Resume a valid nearly-complete encounter. Match the classic position
  // journal to its contact cells, so the real final shot tests the handoff.
  await page.evaluate(()=>{
    const key='shadowops.star-adventures.ground-squad.v1';
    const snapshot=JSON.parse(localStorage.getItem(key)!);
    snapshot.commands.push({officerId:'venn',x:10,y:4},
      {officerId:'dorn',x:13,y:8},{officerId:'mira',x:7,y:4});
    localStorage.setItem(key,JSON.stringify(snapshot));
    localStorage.setItem('shadowops.star-adventures.ground-combat.v1',JSON.stringify({
      version:1,resolved:null,
      start:[{id:'venn',x:10,y:4},{id:'dorn',x:13,y:8},{id:'mira',x:7,y:4}],
      journal:[{type:'fire',officer:'dorn',hostile:'veil'},
        {type:'fire',officer:'venn',hostile:'aegis'}],
    }));
  });
  await page.reload();
  await expect(page.getByTestId('ground-combat-hud')).toHaveAttribute('data-phase','squad',{timeout:25_000});
  await expect(page.getByTestId('ground-unit-venn')).toHaveAttribute('data-grid-x','10');
  await page.getByTestId('ground-select-venn').click();
  await cell(page,11,3).click({force:true});
  await expect(page.getByTestId('ground-move-status')).toContainText('Disparo de Venn a Incursor Aegis');
  await cell(page,11,3).click({force:true});
  await expect(page.getByTestId('ground-shot-effect')).toHaveAttribute('data-lethal','true');
  await expect(page.getByTestId('ground-combat-finish')).toHaveCount(0);
  // One viewport also exercises F5 during the terminal animation.
  if(width===390)await page.reload();
  await expect(page.getByTestId('ground-combat-officer-venn')).toHaveCount(0,{timeout:15_000});
  await expect(page.getByTestId('ground-combat-hud')).toHaveCount(0);
  await expect(page.getByTestId('ground-shot-effect')).toHaveCount(0);
  await expect(page.getByTestId('ground-unit-venn')).toHaveAttribute('data-grid-x','10',{timeout:25_000});
  await expect(page.getByTestId('ground-unit-venn')).toHaveAttribute('data-grid-y','4');
  await expect(page.getByTestId('ground-unit-dorn')).toHaveAttribute('data-grid-x','13');
  await expect(page.getByTestId('ground-unit-dorn')).toHaveAttribute('data-grid-y','8');
  await expect(page.getByTestId('ground-unit-mira')).toHaveAttribute('data-grid-x','7');
  await expect(page.getByTestId('ground-unit-mira')).toHaveAttribute('data-grid-y','4');
  await expect(page.getByTestId('ground-move-preview')).toHaveCount(0);
  await page.screenshot({path:'test-results/ground-auto-explore-'+width+'.png'});
  await page.getByTestId('ground-select-venn').click();
  await expect(page.getByTestId('ground-loot-open-aegis')).toHaveCount(0);
  const approach=page.getByTestId('ground-loot-approach-aegis');
  await expect(approach).toBeVisible();
  await expect(approach).not.toContainText('PA');
  // Select the real corpse on the map, not the HUD shortcut. No pickup or
  // movement occurs until the explicit approach is issued.
  const before=await page.evaluate(()=>localStorage.getItem('shadowops.star-adventures.ground-squad.v1'));
  await cell(page,11,3).click({force:true});
  await expect(page.getByTestId('ground-move-status')).toContainText('Registrar Incursor Aegis');
  await expect(page.getByTestId('ground-loot-panel')).toHaveCount(0);
  expect(await page.evaluate(()=>localStorage.getItem('shadowops.star-adventures.ground-squad.v1'))).toBe(before);
  await page.screenshot({path:'test-results/ground-context-body-approach-'+width+'.png'});
  await approach.click();
  const open=page.getByTestId('ground-loot-open-aegis');
  // Explicit approach opens the same existing inspection on arrival;
  // no loot is transferred until the player chooses a real item.
  await expect(page.getByTestId('ground-loot-panel')).toBeVisible({timeout:20_000});
  await expect(page.getByTestId('ground-loot-take-all')).toContainText('(3)');
  await page.screenshot({path:'test-results/ground-context-body-ready-'+width+'.png'});
  const item=page.getByTestId('ground-loot-take-k47:aegis:energy-cell');
  await expect(item).toHaveText('Recoger');
  await page.screenshot({path:'test-results/ground-resolved-loot-'+width+'.png'});
  await item.click();
  await expect(item).toHaveCount(0);
  await expect(page.getByTestId('ground-loot-carried')).toContainText('Célula energética');
  await page.reload();
  await expect(page.getByTestId('ground-fallen-contact-aegis')).toHaveCount(1,{timeout:25_000});
  await page.getByTestId('ground-select-venn').click();
  await open.click();
  await expect(item).toHaveCount(0);
  await expect(page.getByTestId('ground-loot-carried')).toContainText('Célula energética');
  await expect(page.getByTestId('ground-loot-take-k47:aegis:field-medkit')).toBeEnabled();
  await expect(page.getByTestId('ground-combat-hud')).toHaveCount(0);
  const all=page.getByTestId('ground-loot-take-all');
  await expect(all).toBeEnabled();
  await expect(all).toContainText('(2)');
  await page.screenshot({path:'test-results/ground-field-inspection-'+width+'.png'});
  // Reject the whole batch when the canonical journal cannot be saved.
  await page.evaluate(()=>{
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(key==='shadowops.star-adventures.ground-combat.v1'&&sessionStorage.getItem('fail-pickup')==='yes')
        throw new DOMException('Test quota failure','QuotaExceededError');
      original.call(this,key,value);
    };
    sessionStorage.setItem('fail-pickup','yes');
  });
  await all.click();
  await expect(all).toContainText('(2)');
  await expect(page.getByTestId('ground-loot-panel')).toContainText('No se ha podido guardar');
  await page.evaluate(()=>sessionStorage.removeItem('fail-pickup'));
  await all.click();
  await expect(all).toHaveCount(0);
  await expect(page.getByTestId('ground-loot-panel')).toContainText('Registro completado');
  await expect(page.getByTestId('ground-loot-carried')).toContainText('Botiquín de campaña');
  await expect(page.getByTestId('ground-loot-carried')).toContainText('Carabina de pulsos');
  await page.screenshot({path:'test-results/ground-field-inspection-complete-'+width+'.png'});
  // Return using the existing canonical transporter journey (the classic
  // group anchor is unchanged by individual orders). No injected transition.
  await page.getByTestId('ground-loot-close').click();
  await enablePrototypeViews(page);
  await page.getByTestId('ground-squad-toggle').click();
  for(const action of ['forward','forward','right','right','forward','forward','use'])
    await page.getByTestId('explore-'+action).click();
  const confirm=page.getByTestId('transport-confirm');
  await expect(confirm).toHaveText('Volver al puente');
  // Simulate a real storage quota failure only for the cargo key.
  await page.evaluate(()=>{
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(key==='shadowops.star-adventures.ship-salvage.v1'&&sessionStorage.getItem('fail-cargo')==='yes')
        throw new DOMException('Test quota failure','QuotaExceededError');
      original.call(this,key,value);
    };
    sessionStorage.setItem('fail-cargo','yes');
  });
  await confirm.click();
  await expect(page.getByTestId('transport-salvage-warning')).toBeVisible();
  await expect(confirm).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>!!localStorage.getItem('shadowops.star-adventures.ground-combat.v1'))).toBe(true);
  await page.screenshot({path:'test-results/ground-salvage-transport-retry-'+width+'.png'});
  await page.evaluate(()=>sessionStorage.removeItem('fail-cargo'));
  await confirm.click();
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('shadowops.star-adventures.ground-combat.v1'))).toBe(null);
  const receipts=()=>page.evaluate(()=>{
    const save=JSON.parse(localStorage.getItem('shadowops.star-adventures.ship-salvage.v1')!);
    return save.receipts.flatMap((record:{salvage?:{item:string;officer:string}[]})=>
      (record.salvage??[]).map(({item,officer})=>({item,officer})));
  });
  expect(await receipts()).toEqual([
    {item:'k47:aegis:energy-cell',officer:'venn'},
    {item:'k47:aegis:pulse-carbine',officer:'venn'},
    {item:'k47:aegis:field-medkit',officer:'venn'},
  ]);
  await page.reload();
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  expect(await receipts()).toEqual([
    {item:'k47:aegis:energy-cell',officer:'venn'},
    {item:'k47:aegis:pulse-carbine',officer:'venn'},
    {item:'k47:aegis:field-medkit',officer:'venn'},
  ]);
  await page.screenshot({path:'test-results/ground-salvage-return-'+width+'.png'});
});


for(const width of [390,1280]){
 test('contextual transporter offers whole-team return, cancel and F5 retain squad '+width,async({page})=>{
  test.setTimeout(90000);
  await land(page,width,850);
  await order(page,'dorn',4,3);
  const dorn=page.getByTestId('ground-unit-dorn');
  const board=page.getByTestId('ground-squad-board');
  const saved=()=>page.evaluate(()=>localStorage.getItem('shadowops.star-adventures.ground-squad.v1'));
  const before=await saved();
  const open=async()=>{
    await page.getByTestId('ground-select-venn').click();
    await expect(page.getByTestId('ground-select-venn')).toHaveAttribute('aria-pressed','true');
    await page.waitForTimeout(300);
    const face=page.getByTestId('ground-waypoint-metal-face-beam-out');
    await expect(face).toBeVisible();
    const f=await face.boundingBox(),b=await board.boundingBox();
    if(!f||!b)throw Error('Missing transporter projection');
    await board.click({position:{x:f.x+f.width/2-b.x,y:f.y+f.height/2-b.y}});
    const panel=page.getByTestId('ground-station-context');
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('Regresará todo el equipo');
    await expect(page.getByTestId('ground-station-use')).toBeEnabled();
    await expect(page.getByTestId('transport-confirm')).toHaveCount(0);
    // The map must agree with the panel: the pad at hand is usable, not cut off.
    await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview','allowed');
    await expect(page.getByTestId('ground-move-preview-label')).toContainText('Regresar');
    await page.screenshot({path:'test-results/ground-context-transport-'+width+'.png'});
    await page.getByTestId('ground-station-use').click();
    await expect(page.getByTestId('transport-confirm')).toHaveText('Volver al puente');
    expect(await saved()).toBe(before);
  };
  await open();
  await page.getByTestId('transport-decline').click();
  await expect(board).toBeVisible();
  await expect(dorn).toHaveAttribute('data-grid-y','3');
  expect(await saved()).toBe(before);
  await open();
  await page.reload();
  // Spatial checkpoints deliberately never persist pending dialogs.
  await expect(board).toBeVisible();
  await expect(page.getByTestId('transport-confirm')).toHaveCount(0);
  await expect(dorn).toHaveAttribute('data-grid-y','3');
  expect(await saved()).toBe(before);
  await open();
  await page.screenshot({path:'test-results/ground-context-transport-confirm-'+width+'.png'});
  await page.getByTestId('transport-confirm').click();
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25000});
  await expect.poll(saved).toBe(null);
 });
}


// A distant officer carrying recovered gear walks to the pad from one explicit
// order. Venn stands on the nearest side, so the approach must pick another.
for(const width of [390,1280]){
 test('contextual transporter walks a distant carrier in and banks cargo, also after a failed save '+width,async({page})=>{
  test.setTimeout(150_000);
  await land(page,width,850);
  await order(page,'dorn',4,3);
  await page.evaluate(()=>{
    localStorage.setItem('shadowops.star-adventures.ground-combat.v1',JSON.stringify({
      version:1,resolved:'victory',
      start:[{id:'venn',x:10,y:4},{id:'dorn',x:13,y:8},{id:'mira',x:7,y:4}],
      journal:[{type:'fire',officer:'dorn',hostile:'veil'},
        {type:'loot',officer:'dorn',hostile:'veil',item:'k47:veil:encrypted-comms'},
        {type:'fire',officer:'venn',hostile:'aegis'},{type:'fire',officer:'venn',hostile:'aegis'}],
    }));
  });
  await page.reload();
  const board=page.getByTestId('ground-squad-board'),dorn=page.getByTestId('ground-unit-dorn');
  await expect(dorn).toHaveAttribute('data-grid-y','3',{timeout:25_000});
  await expect(page.getByTestId('ground-combat-hud')).toHaveCount(0);
  await page.getByTestId('ground-select-dorn').click();
  await expect(page.getByTestId('ground-select-dorn')).toHaveAttribute('aria-pressed','true');
  await page.waitForTimeout(300);
  const face=page.getByTestId('ground-waypoint-metal-face-beam-out');
  const f=await face.boundingBox(),b=await board.boundingBox();
  if(!f||!b)throw Error('Missing transporter projection');
  await board.click({position:{x:f.x+f.width/2-b.x,y:f.y+f.height/2-b.y}});
  await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview','allowed');
  await expect(page.getByTestId('ground-move-preview-label')).toContainText('Regresar');
  const promised=await page.getByTestId('ground-move-preview').getAttribute('data-preview-target');
  const use=page.getByTestId('ground-station-use');
  await expect(use).toHaveText('Acercarse · Solicitar transporte');
  await page.screenshot({path:'test-results/ground-context-transport-approach-'+width+'.png'});
  await use.click();
  // Arrival issues the request; leaving still needs the team confirmation.
  const confirm=page.getByTestId('transport-confirm');
  await expect(confirm).toHaveText('Volver al puente',{timeout:20_000});
  const x=Number(await dorn.getAttribute('data-grid-x')),y=Number(await dorn.getAttribute('data-grid-y'));
  expect(Math.abs(x-4)+Math.abs(y-6)).toBe(1);
  expect([x,y]).not.toEqual([4,5]);
  expect(x+','+y,'the officer stops on the side the map promised').toBe(promised);
  await page.evaluate(()=>{
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(key==='shadowops.star-adventures.ship-salvage.v1'&&sessionStorage.getItem('fail-cargo')==='yes')
        throw new DOMException('Test quota failure','QuotaExceededError');
      original.call(this,key,value);
    };
    sessionStorage.setItem('fail-cargo','yes');
  });
  await confirm.click();
  await expect(page.getByTestId('transport-salvage-warning')).toBeVisible();
  await expect(confirm).toBeVisible();
  await page.evaluate(()=>sessionStorage.removeItem('fail-cargo'));
  await confirm.click();
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  await page.reload();
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  expect(await page.evaluate(()=>{
    const save=JSON.parse(localStorage.getItem('shadowops.star-adventures.ship-salvage.v1')!);
    return save.receipts.flatMap((record:{journal?:{type:string;item?:string;officer:string}[]})=>
      (record.journal??[]).filter(event=>event.type==='loot').map(({item,officer})=>({item,officer})));
  })).toEqual([{item:'k47:veil:encrypted-comms',officer:'dorn'}]);
 });
}
