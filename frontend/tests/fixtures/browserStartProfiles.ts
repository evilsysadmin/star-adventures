import {readFileSync} from 'node:fs';
import {expect,type Page} from '@playwright/test';
import {bankGroundSalvage,serializeShipSalvage,startShipSalvage} from '../../../src/shipSalvage.mjs';
import {identifyShipEquipment,serializeShipResearch,startShipResearch} from '../../../src/shipResearch.mjs';
import {composeGroundExpansion} from '../../../src/groundWideLayout.mjs';
import {appendResolvedSalvage} from '../../../src/groundResolvedSalvage.mjs';
import {startAwayTeam} from '../../../src/awayTeam.mjs';
import {startGroundSquadPositions} from '../../../src/groundSquadPositions.mjs';
import {startGroundRealtimeWorld} from '../../../src/groundRealtimeWorld.mjs';
import {serializeGroundWideTrial} from '../../../src/groundWideTrialSave.mjs';

// Browser-only starting profiles; never import these into product code.
// Select explicitly with test.use({storageState: ...}) at file/describe scope.
// A fresh player begins at captain-controls; existing diagnostics expose
// the legacy explore-right/forward/use controls. Assert the expected entry
// point before attempting deployment, rather than retrying the wrong flow.
export const freshCaptainStorageState = () => ({cookies:[],origins:[]});

// Earlier views (classic first-person camera, schematic map, tactical lab)
// are opt-in for a captain. Reach them as a player does: menu -> Options.
export async function enablePrototypeViews(page:Page){
  await page.getByTestId('game-menu-open').click();
  await page.getByTestId('game-options').click();
  await page.getByTestId('game-prototypes').check();
  await page.keyboard.press('Escape');
  await page.getByTestId('game-resume').click();
}

// A captain back on the bridge after really evacuating the civilians, as the
// medical rescue records it. Mission 002 opens from here.
export const completedRescueStorageState = () => ({cookies:[],origins:[{
  origin:'http://127.0.0.1:4173',
  localStorage:[{name:'shadowops.star-adventures.outpost-orders.v1',value:JSON.stringify({
    saveVersion:1,mandateId:'outpost-orders',actions:[
      {type:'record',incidentId:'field-medical-evacuation',orderId:'evacuate',kind:'rescue',witnesses:['mira'],public:true},
      {type:'resolve',orderId:'evacuate',incidentId:'field-medical-evacuation',status:'completed'},
    ]})}],
}]});

// Both missions played: the save the expedition itself writes for each branch.
export const completedArrayStorageState = (route:'life-support'|'research') => {
  const content=(path:string)=>JSON.parse(readFileSync('../content/scenes/'+path,'utf8'));
  const world=composeGroundExpansion(content('meridian.json'),content('k47-wide-plan.json'));
  const away=startAwayTeam();
  const legacy=startGroundSquadPositions(world,{version:1,area:'surface',...world.scenes.surface.spawn,pending:null},away);
  const evidence=route==='research'?'verified':'sealed';
  const state=completedRescueStorageState();
  state.origins[0].localStorage.push({name:'shadowops.star-adventures.k47-wide-trial.motion.v1',
    value:serializeGroundWideTrial(world,away,legacy,startGroundRealtimeWorld(world,away,legacy),{
      version:1,powerRoute:route,evidence,
      journal:[{code:'relay.'+route,officerId:'venn'},{code:'lab.'+evidence,officerId:'venn'}]})});
  return state;
};

// Devices brought back from a first landing and identified aboard
// (by default the two that change a fight).
export const identifiedGearStorageState = (ids:readonly string[]=['encrypted-comms','sensor-jammer']) => {
  const world=JSON.parse(readFileSync('../content/scenes/meridian.json','utf8'));
  const item=(id:string)=>'k47:veil:'+id,devices=ids.map(item);
  const cargo=bankGroundSalvage(world,startShipSalvage(),{version:1,resolved:'victory',
    start:[{id:'venn',x:10,y:4},{id:'dorn',x:13,y:8},{id:'mira',x:7,y:4}],
    journal:[{type:'fire',officer:'dorn',hostile:'veil'},
      ...devices.map(device=>({type:'loot',officer:'dorn',hostile:'veil',item:device})),
      {type:'fire',officer:'venn',hostile:'aegis'},{type:'fire',officer:'venn',hostile:'aegis'}]}).save;
  // Venn (science) or Rhee (engineering) qualifies for every device.
  const research=devices.reduce((done,device)=>identifyShipEquipment(world,cargo,done,
    device.endsWith('sensor-jammer')?'rhee':'venn',device),startShipResearch());
  return {cookies:[],origins:[{origin:'http://127.0.0.1:4173',localStorage:[
    {name:'shadowops.star-adventures.ship-salvage.v1',value:serializeShipSalvage(world,cargo)},
    {name:'shadowops.star-adventures.ship-research.v1',value:serializeShipResearch(world,cargo,research)}]}]};
};

// Aegis neutralised on an earlier landing; Venn searched the body and the
// field medkit reached the hold. Aegis gear needs no analysis.
// One recognisable Aegis device already banked from an earlier landing.
export const aegisMedkitStorageState = (item='k47:aegis:field-medkit') => {
  const world=JSON.parse(readFileSync('../content/scenes/meridian.json','utf8'));
  const fought={version:1,resolved:'victory',
    start:[{id:'venn',x:10,y:4},{id:'dorn',x:13,y:8},{id:'mira',x:7,y:4}],
    journal:[{type:'fire',officer:'dorn',hostile:'veil'},
      {type:'fire',officer:'venn',hostile:'aegis'},{type:'fire',officer:'venn',hostile:'aegis'}]};
  const beside={version:1,origin:{x:11,y:4,heading:'N'},squad:['venn','dorn','mira'],commands:[]};
  const searched=appendResolvedSalvage(world,fought,beside,'venn','aegis',item);
  const cargo=bankGroundSalvage(world,startShipSalvage(),searched).save;
  return {cookies:[],origins:[{origin:'http://127.0.0.1:4173',localStorage:[
    {name:'shadowops.star-adventures.ship-salvage.v1',value:serializeShipSalvage(world,cargo)}]}]};
};

export const groundCell=(page:Page,x:number,y:number)=>
  page.getByTestId('ground-squad-board').locator('polygon[data-cell-id="'+x+','+y+'"]');

// Select one officer and let the phone camera re-centre on them.
export async function focusGroundOfficer(page:Page,officer:string){
  await page.getByTestId('ground-select-'+officer).click();
  await expect(page.getByTestId('ground-select-'+officer)).toHaveAttribute('aria-pressed','true');
  const board=page.getByTestId('ground-squad-board');
  let pan=await board.getAttribute('data-camera-pan');
  await expect.poll(async()=>{
    await page.waitForTimeout(250);
    const now=await board.getAttribute('data-camera-pan');
    const settled=now===pan;pan=now;return settled;
  },{timeout:10_000}).toBe(true);
}

// Plan and confirm one walk on the landing map, as a player does.
export async function orderGroundOfficer(page:Page,officer:string,x:number,y:number){
  await focusGroundOfficer(page,officer);
  const unit=page.getByTestId('ground-unit-'+officer);
  await groundCell(page,x,y).click({force:true});
  await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview-mode','planned');
  await groundCell(page,x,y).click({force:true});
  await expect(unit).toHaveAttribute('data-grid-x',String(x),{timeout:20_000});
  await expect(unit).toHaveAttribute('data-grid-y',String(y));
  await expect(unit).toHaveAttribute('data-walk-phase','idle',{timeout:20_000});
}

export async function landOuterArray(page:Page){
  await page.goto('/');
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  await page.getByTestId('outer-array-deploy').click();
  await page.getByTestId('transport-confirm').click();
  await expect(page.getByTestId('wide-squad-board')).toBeVisible();
}

export async function extractOuterArray(page:Page){
  await page.getByTestId('wide-extract').click();
  await page.getByTestId('wide-extract-confirm').click();
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
}

// Relative to the frontend working directory, as in playwright.config.ts.
export const legacyDiagnosticsStorageState = './tests/tactical-existing.storageState.json';

// Hold position for one patrol beat («Esperar», offered while a patrol is
// in sight or read by the scanner).
export async function waitGroundBeats(page:Page,beats:number){
  const wait=page.getByTestId('ground-wait');
  for(let beat=0;beat<beats;beat++){
    await expect(wait).toBeEnabled();
    await wait.click();
  }
}

// Each order takes the patrol beats its walk needs, so journeys wait on the
// pose Aegis must have rather than count beats.
async function aegisPose(page:Page){
  const aegis=page.getByTestId('ground-hostile-aegis');
  if(!await aegis.count())return null;
  return [await aegis.getAttribute('data-grid-x'),await aegis.getAttribute('data-grid-y'),
    await aegis.getAttribute('data-heading')].join();
}

// Hold position until Aegis, in sight or read by the scanner, stands at this
// cell facing this way.
export async function waitForAegis(page:Page,x:number,y:number,heading:string){
  for(let beat=0;beat<7;beat++){
    const pose=await aegisPose(page);
    if(pose===null)throw new Error('Aegis is neither in sight nor read by the scanner');
    if(pose===[x,y,heading].join())return;
    await waitGroundBeats(page,1);
  }
  throw new Error('Aegis did not reach '+x+','+y+' '+heading);
}

// Hold position until Aegis has left its post and walks north: the corridor
// east is unwatched for this beat and the next. Seen at its post, a reading
// that is lost on the next beat also means it walked off north, out of the
// scanner's four cells.
export async function waitForAegisRound(page:Page){
  let atPost=false;
  for(let beat=0;beat<7;beat++){
    const pose=await aegisPose(page);
    if(pose==='11,2,N'||(pose===null&&atPost))return;
    if(pose===null)throw new Error('Aegis is neither in sight nor read by the scanner');
    atPost=pose==='11,3,W';
    await waitGroundBeats(page,1);
  }
  throw new Error('Aegis did not start its round');
}

// The stealthy way past Aegis on K-47: walks stop where a contact first
// notices the team, and at its post Aegis watches every passage east. Venn
// walks to 8,4 in short legs (the phone camera follows her; three beats in
// all) and reads it with her scanner, the team waits for its round and Venn
// crosses to 10,5 unseen. Leaves the patrol clock at beat 5, Aegis at 11,1
// facing west.
export async function slipPastAegis(page:Page){
  await orderGroundOfficer(page,'venn',7,4);
  await orderGroundOfficer(page,'venn',8,4);
  await waitForAegisRound(page);
  await orderGroundOfficer(page,'venn',10,5);
}

// After slipPastAegis: Dorn comes up to 8,4, two beats in which Aegis walks
// back to its post (beat 7, 11,3 facing west), read by Venn's scanner.
export async function waitForAegisAtPost(page:Page){
  await orderGroundOfficer(page,'dorn',8,4);
  await waitForAegis(page,11,3,'W');
}

// Contact at Aegis's post with Venn at 10,4 and Dorn behind her at 8,4: slip
// past, wait for Aegis to return, then step into its view. The encounter
// starts at beat 7, Aegis at 11,3 W.
export async function engageAegisAtPost(page:Page){
  await slipPastAegis(page);
  await waitForAegisAtPost(page);
  await orderGroundOfficer(page,'venn',10,4);
}

// Mira lands on 5,5, the short way from the pad into the south rooms (5,6).
// With her there a walk to 5,6 routes round through the corridor Aegis
// watches, and stops in its view. Step her aside to 6,5 and hand the
// selection back to Venn.
export async function stepMiraAside(page:Page){
  await focusGroundOfficer(page,'mira');
  await groundCell(page,6,5).click({button:'right'});
  const mira=page.getByTestId('ground-unit-mira');
  await expect(mira).toHaveAttribute('data-grid-x','6',{timeout:30_000});
  await expect(mira).toHaveAttribute('data-grid-y','5');
  await expect(mira).toHaveAttribute('data-walk-phase','idle',{timeout:30_000});
  await focusGroundOfficer(page,'venn');
}
