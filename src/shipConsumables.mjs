// Single-use devices from the hold. The ledger lists spent instances; it is
// validated against the cargo receipts, never trusted on its own. Pure rules.
import { replayShipSalvage } from './shipSalvage.mjs';

export const EMERGENCY_CELL = 'energy-cell';
export const SHIP_CONSUMPTION_VERSION = 1;
const fail = message => { throw new RangeError(message); };
const exact = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).sort().join('|') === keys.slice().sort().join('|');

export const startShipConsumption = () => ({ version: SHIP_CONSUMPTION_VERSION, used: [] });

/** Spent instance IDs, after checking each against the hold. */
export function replayShipConsumption(world, cargoSave, ledger) {
  if (!exact(ledger, ['version', 'used']) || ledger.version !== SHIP_CONSUMPTION_VERSION ||
    !Array.isArray(ledger.used)) fail('Invalid consumption ledger');
  const cargo = new Map(replayShipSalvage(world, cargoSave).map(item => [item.instanceId, item]));
  const spent = new Set();
  for (const instanceId of ledger.used) {
    const item = cargo.get(instanceId);
    if (!item || item.id !== EMERGENCY_CELL || spent.has(instanceId)) fail('Invalid spent item');
    spent.add(instanceId);
  }
  return Object.freeze([...spent]);
}
/** The energy cell the team can still spend, or null. */
export function availableEmergencyCell(world, cargoSave, ledger) {
  const spent = new Set(replayShipConsumption(world, cargoSave, ledger));
  return replayShipSalvage(world, cargoSave)
    .find(item => item.id === EMERGENCY_CELL && !spent.has(item.instanceId))?.instanceId ?? null;
}
/** Spend one energy cell; never mutates the caller's ledger. */
export function spendEmergencyCell(world, cargoSave, ledger) {
  const instanceId = availableEmergencyCell(world, cargoSave, ledger);
  if (!instanceId) fail('No energy cell aboard');
  return { version: SHIP_CONSUMPTION_VERSION, used: [...ledger.used, instanceId] };
}
