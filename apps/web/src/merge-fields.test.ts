import { DEMO_MERGES } from '@bms/shared/demo-merges';
import { loadMergeSet } from '@bms/shared/merge-sets';
import { expect, it } from 'vitest';
import { withSet } from './merge-fields.tsx';

it('brings the words of the new pictures, but keeps what the maker wrote', async () => {
  const [tasks, music] = await Promise.all([loadMergeSet('tasks'), loadMergeSet('music')]);
  const { config } = DEMO_MERGES.tasks;
  const mine = { ...config, names: ['My note', ...config.names.slice(1)], winLine: 'Mine!' };
  const next = withSet(mine, tasks, music);
  expect(next.names).toEqual(['My note', ...music.items.slice(1).map(({ name }) => name)]);
  expect(next).toMatchObject({
    set: 'music',
    winLine: 'Mine!',
    loseLine: music.loseLine,
    arena: music.arena,
    song: music.song,
  });
  expect(withSet(withSet(config, tasks, music), music, tasks)).toEqual(config);
});
