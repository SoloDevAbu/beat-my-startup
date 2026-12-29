import { DEMO_MERGES } from '@bms/shared/demo-merges';
import { expect, it } from 'vitest';
import { withWords } from './merge-fields.tsx';

it('brings the words of the new pictures, but keeps what the maker wrote', () => {
  const opened = DEMO_MERGES.productivity.config;
  const music = DEMO_MERGES.music.config;
  const mine = { ...opened, names: ['My note', ...opened.names.slice(1)], winLine: 'Mine!' };
  const { set, loseLine, arena, song, names } = music;
  const next = withWords(mine, opened, music);
  expect(next).toMatchObject({ set, loseLine, arena, song, winLine: 'Mine!' });
  expect(next.names).toEqual(['My note', ...names.slice(1)]);
  expect(withWords(withWords(opened, opened, music), music, opened)).toEqual(opened);
});
