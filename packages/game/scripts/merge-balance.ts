/** `pnpm merge-balance [games]` prints how simulated players do in the merge game. Estimates only. */
import { MERGE_SKILLS, mergeTriesToWin, simulateMerge } from '../src/merge/bot.ts';

const games = Number(process.argv[2] ?? 150);
const seeds = Array.from({ length: games }, (_, i) => i + 1);
const middle = (list: number[]) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;

for (const [name, skill] of Object.entries(MERGE_SKILLS)) {
  const plays = seeds.map((seed) => simulateMerge(seed, skill));
  const wins = plays.filter(({ outcome }) => outcome === 'win');
  const seconds = (list: typeof plays) =>
    (middle(list.map((p) => p.durationMs)) / 1_000).toFixed(0);
  const losses = plays.filter(({ outcome }) => outcome === 'lose');
  console.log(
    `${name.padEnd(9)} wins ${((wins.length / games) * 100).toFixed(0).padStart(3)}%`,
    ` win after ${seconds(wins)} s, loss after ${seconds(losses)} s,`,
    ` drops ${middle(plays.map((p) => p.drops))}, best level ${middle(plays.map((p) => p.bestLevel))}`,
  );
}
const tries = seeds.map((seed) => mergeTriesToWin(seed));
const share = (max: number) =>
  `${((tries.filter((t) => t <= max).length / games) * 100).toFixed(0)}%`;
console.log(
  `first win of a new player: middle try ${middle([...tries])}, by try 1 ${share(1)}, 3 ${share(3)}, 6 ${share(6)}`,
);
