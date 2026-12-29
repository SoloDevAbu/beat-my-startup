import { drawToken } from '@bms/game/merge-art';
import { MERGE_LEVELS, type MergeSet, type MergeSetId, type Palette } from '@bms/shared';
import { loadMergeSet } from '@bms/shared/merge-sets';
import { Picture } from './portrait.tsx';
import { useLoad } from './use-load.ts';

/** Half the width of a picture in its own pixels, which is sharp at the size we show. */
const RADIUS = 28;

/** Null until the pictures are there. */
export function useMergeSet(id: MergeSetId): MergeSet | null {
  const state = useLoadedSet(id);
  return state && 'data' in state ? state.data : null;
}

/** The same, for a page that has nothing else to show when they do not load. */
export const useLoadedSet = (id: MergeSetId) => useLoad(id, () => loadMergeSet(id));

/** One thing of a merge game, in the brand colors. */
export function Token({ set, palette, level }: { set: MergeSet; palette: Palette; level: number }) {
  return (
    <Picture
      draw={() => drawToken(set, palette, level, RADIUS)}
      drawnFrom={[set, palette, level]}
      className="token"
    />
  );
}

/** All seven, from the smallest to the one that wins. */
export function Tokens({ set: id, palette }: { set: MergeSetId; palette: Palette }) {
  const set = useMergeSet(id);
  return (
    <div className="tokens">
      {set &&
        Array.from({ length: MERGE_LEVELS }, (_, i) => (
          <Token key={i} set={set} palette={palette} level={i + 1} />
        ))}
    </div>
  );
}
