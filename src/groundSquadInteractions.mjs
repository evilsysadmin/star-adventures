// Authenticated-in-campaign ground interactions derive the actual operator pose
// from the independently replayed squad journal, never from the legacy camera.
import { replayGroundSquadPositions } from './groundSquadPositions.mjs';
import { applyExploration, validateExploration } from './spatial.mjs';

const DIRECTIONS = [
  { dx: 0, dy: -1, heading: 'N' },
  { dx: 1, dy: 0, heading: 'E' },
  { dx: 0, dy: 1, heading: 'S' },
  { dx: -1, dy: 0, heading: 'W' },
];

/**
 * Resolve an existing station through canonical "use" rules, but from the
 * specified deployed officer's real saved cell. Do not mutate the campaign
 * camera, the journal or the mission; the caller invokes an authorized action.
 */
export function groundStationUse(world, away, snapshot, officerId, stationId) {
  const officers = replayGroundSquadPositions(world, away, snapshot).officers;
  if (typeof officerId !== 'string' || typeof stationId !== 'string')
    throw new TypeError('Invalid ground interaction identifiers');
  const officer = officers.find(unit => unit.id === officerId);
  const station = world.scenes.surface.objects.find(item =>
    item.id === stationId && item.type === 'station');
  if (!officer || !station) throw new RangeError('Unknown deployed officer or station');
  const direction = DIRECTIONS.find(step =>
    officer.x + step.dx === station.x && officer.y + step.dy === station.y);
  if (!direction) throw new RangeError('Selected officer is not adjacent to station');

  const pose = {
    version: 1, area: 'surface', x: officer.x, y: officer.y,
    heading: direction.heading, pending: null,
  };
  const result = applyExploration(world, pose, { type: 'use' });
  if (result.event.type !== 'station' || result.event.stationId !== stationId)
    throw new RangeError('Station cannot be used from this officer');
  return { pose, event: result.event };
}


// Offer the authored surface return only. Keep the independent campaign
// anchor intact so decline / F5 cannot reset the tactical squad journal.
// Callers must derive the operator pose from validated ground positions.
export function offerGroundReturnFromPose(world, anchor, pose) {
  validateExploration(world, anchor);
  if(anchor.area!=='surface'||anchor.pending!==null||pose.area!=='surface'||pose.pending!==null)
    throw new RangeError('Return requires an idle surface transition');
  const result=applyExploration(world,pose,{type:'use'});
  if(result.event.type!=='transition-offered'||result.state.pending?.id!=='beam-out'||
     result.state.pending.to!=='bridge')throw new RangeError('Officer must face the return transporter');
  const state={...anchor,pending:{...result.state.pending}};
  validateExploration(world,state);
  return {state,event:result.event};
}

export function groundReturnOffer(world,away,snapshot,anchor,officerId) {
  const officers=replayGroundSquadPositions(world,away,snapshot).officers;
  // Turning the legacy camera is not a change of ground anchor.
  if(anchor.x!==snapshot.origin.x||anchor.y!==snapshot.origin.y)
    throw new RangeError('Ground return anchor mismatch');
  const officer=officers.find(unit=>unit.id===officerId);
  const pad=world.scenes.surface.objects.find(item=>item.id==='beam-out'&&item.type==='transition'&&item.to==='bridge');
  if(!officer||!pad)throw new RangeError('Unknown deployed operator or return transporter');
  const direction=DIRECTIONS.find(step=>officer.x+step.dx===pad.x&&officer.y+step.dy===pad.y);
  if(!direction)throw new RangeError('Selected officer is not adjacent to return transporter');
  return offerGroundReturnFromPose(world,anchor,{
    version:1,area:'surface',x:officer.x,y:officer.y,heading:direction.heading,pending:null,
  });
}

/** Emergency return: a spent energy cell powers the transport lock from
 * wherever the team stands, even mid-encounter. The caller must have spent
 * the cell first (src/shipConsumables.mjs); confirmation is unchanged. */
export function emergencyReturnOffer(world, anchor) {
  validateExploration(world, anchor);
  if(anchor.area!=='surface'||anchor.pending!==null)
    throw new RangeError('Emergency return requires an idle surface party');
  const pad=world.scenes.surface.objects.find(item=>item.id==='beam-out'&&item.type==='transition'&&item.to==='bridge');
  if(!pad)throw new RangeError('No return transporter');
  const state={...anchor,pending:{id:pad.id,to:pad.to}};
  validateExploration(world,state);
  return {state,event:{type:'transition-offered',target:pad.to,label:pad.label}};
}
