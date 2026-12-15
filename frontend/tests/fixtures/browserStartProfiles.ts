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

// Plan and confirm one walk on the landing map, as a player does.
export async function orderGroundOfficer(page:Page,officer:string,x:number,y:number){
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
