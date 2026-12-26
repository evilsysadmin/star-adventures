import {useRef} from 'react';

// Walking produces a NEW Set of explored/visible cells on every animation
// frame even though its contents change only when the walker crosses a
// tile. Returning the previous Set when the contents are identical lets the
// memoized map layers skip re-rendering on all the frames in between.
export function sameCells(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a === b) return true;
  if (a.size !== b.size) return false;
  for (const cell of a) if (!b.has(cell)) return false;
  return true;
}

export function useStableCellSet(cells: ReadonlySet<string>): ReadonlySet<string> {
  const previous = useRef(cells);
  if (!sameCells(previous.current, cells)) previous.current = cells;
  return previous.current;
}
