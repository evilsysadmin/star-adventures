import {readFileSync} from 'node:fs';
import {expect,type Page} from '@playwright/test';
import {composeGroundExpansion} from '../../../src/groundWideLayout.mjs';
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
