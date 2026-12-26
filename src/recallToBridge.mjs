// Ship-initiated recall: the whole team is beamed up from wherever it stands.
// It only uses the authored return transition and never resolves an order.
import { validateExploration } from './spatial.mjs';

export function recallToBridge(world, position) {
  validateExploration(world, position);
  const exit = world.scenes.surface?.objects.find(item =>
    item.id === 'beam-out' && item.type === 'transition' && item.to === 'bridge');
  if (position.area !== 'surface' || position.pending || !exit || !world.scenes.bridge?.spawn)
    throw new Error('Recall unavailable');
  const returned = { version: 1, area: exit.to, ...world.scenes[exit.to].spawn, pending: null };
  validateExploration(world, returned);
  return returned;
}
