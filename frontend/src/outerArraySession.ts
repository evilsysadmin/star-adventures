// Mission 002 as the ship sees it. The expedition owns its save; the bridge
// only reads what was really decided there, and never invents progress.
import baseWorld from '../../content/scenes/meridian.json';
import plan from '../../content/scenes/k47-wide-plan.json';
import {composeGroundExpansion} from '../../src/groundWideLayout.mjs';
import {startWideMission,wideMissionConsequences} from '../../src/groundWideMission.mjs';
import {K47_WIDE_TRIAL_ACTIVE_KEY,K47_WIDE_TRIAL_SAVE_KEY,readGroundWideMission} from '../../src/groundWideTrialSave.mjs';

export const outerArrayPlan=plan;
export const outerArrayWorld=composeGroundExpansion(baseWorld,plan);

export type OuterArrayReport={
  progress:0|1|2;powerRoute:'life-support'|'research'|null;
  complete:boolean;evidenceVerified:boolean;
};

export function readOuterArray(storage:Pick<Storage,'getItem'>|null):OuterArrayReport{
  let mission=startWideMission();
  try{
    const raw=storage?.getItem(K47_WIDE_TRIAL_SAVE_KEY);
    if(raw)mission=readGroundWideMission(outerArrayWorld,raw);
  }catch{/* unreadable: the expedition itself also starts over */}
  const {complete,evidenceVerified}=wideMissionConsequences(mission);
  return {progress:mission.journal.length as 0|1|2,powerRoute:mission.powerRoute,complete,evidenceVerified};
}

/** What a finished expedition establishes for the rest of the campaign. */
export function outerArrayFact(report:OuterArrayReport):string|null{
  if(!report.complete)return null;
  return report.evidenceVerified?'array-samples-verified':'array-shelter-powered';
}

/** A new campaign must not inherit decisions taken in the previous one. */
export function clearOuterArray(storage:Pick<Storage,'removeItem'>|null):void{
  for(const key of [K47_WIDE_TRIAL_SAVE_KEY,K47_WIDE_TRIAL_ACTIVE_KEY])
    try{storage?.removeItem(key);}catch{/* storage blocked */}
}
