// A tiny stack of in-game "cancel" layers. The shell's Escape key first
// asks the newest layer to cancel something (e.g. a planned ground order);
// only when nothing was cancelled does Escape open the pause menu.
type Cancel = () => boolean;
const layers: Cancel[] = [];

export function pushEscapeLayer(cancel: Cancel): () => void {
  layers.push(cancel);
  return () => {
    const index = layers.lastIndexOf(cancel);
    if (index >= 0) layers.splice(index, 1);
  };
}

export function consumeEscape(): boolean {
  for (let index = layers.length - 1; index >= 0; index--) if (layers[index]()) return true;
  return false;
}
