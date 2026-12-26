// Separate v2 encounter checkpoint: v1 training saves must never be silently
// reinterpreted as hostile-occupied missions. Derived positions are replayed,
// never accepted from storage. No browser, renderer or network dependency.
import {
  type MissionAction, type ScenarioId,
} from './isoScenarioCampaign.ts';
import {
  readScenarioEnvelope, writeScenarioEnvelope, replayScenarioCommands,
} from './isoScenarioCheckpoint.ts';
import { replayHostileEncounter, type HostileEncounter } from './isoScenarioHostileEncounter.ts';

export const HOSTILE_ENCOUNTER_CHECKPOINT_VERSION = 2;
export const HOSTILE_ENCOUNTER_SAVE_KEY = 'shadowops.star-adventures.hostile-encounter.v2';

export type HostileEncounterHistory = Readonly<{
  scenarioId: ScenarioId;
  actions: readonly MissionAction[];
  encounter: HostileEncounter;
}>;

export function replayHostileEncounterCommands(
  scenarioId: ScenarioId, commands: readonly MissionAction[],
): HostileEncounterHistory {
  // The existing strict command parser rejects unknown keys, malformed
  // actions and oversized histories before hostile replay begins.
  const parsed = replayScenarioCommands(scenarioId, commands);
  const encounter = replayHostileEncounter(scenarioId, parsed.actions);
  return Object.freeze({
    scenarioId: parsed.scenarioId,
    actions: Object.freeze([...parsed.actions]),
    encounter,
  });
}

export function serializeHostileEncounterCheckpoint(
  scenarioId: ScenarioId, commands: readonly MissionAction[],
): string {
  const history = replayHostileEncounterCommands(scenarioId, commands);
  return writeScenarioEnvelope(HOSTILE_ENCOUNTER_CHECKPOINT_VERSION, history, 'Hostile encounter');
}

export function deserializeHostileEncounterCheckpoint(raw: string): HostileEncounterHistory {
  const { scenarioId, actions } = readScenarioEnvelope(raw, HOSTILE_ENCOUNTER_CHECKPOINT_VERSION, 'hostile encounter');
  return replayHostileEncounterCommands(scenarioId, actions as MissionAction[]);
}
