/**
 * `pnpm balance [fights]` prints how simulated players do. The results are estimates: the bots are
 * guesses about people, so a real play test still decides.
 */
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { ATTACK_IDS, type BossConfig, DIFFICULTIES, type Difficulty } from '@bms/shared';
import { sampleBoss } from '@bms/shared/testing';
import { SKILLS, type SkillName } from '../src/bots/bot.ts';
import { type SimulatedPlay, simulate, triesToWin } from '../src/bots/simulate.ts';
import { Rng } from '../src/sim/rng.ts';

interface Job {
  group: string;
  skill: SkillName;
  seed: number;
  config: BossConfig;
}
interface Result {
  group: string;
  play: SimulatedPlay;
}
interface Work {
  jobs: Job[];
  /** Bosses for new players who get better with every try. */
  journeys: { seed: number; config: BossConfig }[];
}
interface Done {
  results: Result[];
  tries: { boss: string; difficulty: Difficulty; tries: number }[];
}

if (isMainThread) {
  await main();
} else {
  const { jobs, journeys }: Work = workerData;
  const results: Result[] = jobs.map(({ group, config, seed, skill }) => ({
    group,
    play: simulate(config, seed, SKILLS[skill]),
  }));
  const tries = journeys.map(({ seed, config }) => ({
    boss: config.bossName,
    difficulty: config.difficulty,
    tries: triesToWin(config, seed),
  }));
  parentPort?.postMessage({ results, tries } satisfies Done);
}

async function main(): Promise<void> {
  const fights = Number(process.argv[2] ?? 200);
  const seeds = Array.from({ length: fights }, (_, i) => i + 1);
  const skills = Object.keys(SKILLS) as SkillName[];

  const { tries } = await split({
    jobs: [],
    journeys: DIFFICULTIES.flatMap((difficulty) =>
      seeds.map((seed) => ({ seed, config: randomBoss(seed, difficulty) })),
    ),
  });
  console.log(`Tries until the first win, for ${fights} new players who improve with each try`);
  console.table(
    Object.fromEntries(
      DIFFICULTIES.map((difficulty) => {
        const mine = tries.filter((t) => t.difficulty === difficulty).map((t) => t.tries);
        const within = (n: number) => mine.filter((t) => t <= n).length / mine.length;
        return [
          difficulty,
          {
            median: median(mine),
            'first try %': Math.round(within(1) * 100),
            'within 3 %': Math.round(within(3) * 100),
            'within 6 %': Math.round(within(6) * 100),
          },
        ];
      }),
    ),
  );

  // Every boss needs a fair chance, so look at each set of attacks and not only at the average.
  const perBoss = 9;
  const { tries: bySet } = await split({
    jobs: [],
    journeys: seeds.slice(0, Math.ceil(fights / 3)).flatMap((boss) =>
      Array.from({ length: perBoss }, (_, i) => ({
        seed: boss * perBoss + i,
        config: { ...randomBoss(boss, 'normal'), bossName: String(boss) },
      })),
    ),
  });
  const bosses = [...new Set(bySet.map((t) => t.boss))];
  const medians = bosses.map((boss) =>
    median(bySet.filter((t) => t.boss === boss).map((t) => t.tries)),
  );
  const good = medians.filter((m) => m >= 3 && m <= 6).length / medians.length;
  console.log(
    `Normal bosses with a median of 3 to 6 tries: ${Math.round(good * 100)}% of ${medians.length}` +
      ` (from ${Math.min(...medians)} to ${Math.max(...medians)})`,
  );

  const byPlayer = await run(
    DIFFICULTIES.flatMap((difficulty) =>
      skills.flatMap((skill) =>
        seeds.map((seed) => ({
          group: `${difficulty} / ${skill}`,
          skill,
          seed,
          config: randomBoss(seed, difficulty),
        })),
      ),
    ),
  );
  console.log(`Random bosses, ${fights} fights each`);
  console.table(byPlayer);

  const alone = await run(
    ATTACK_IDS.flatMap((id) =>
      skills.flatMap((skill) =>
        seeds.slice(0, Math.ceil(fights / 5)).map((seed) => ({
          group: `${id} / ${skill}`,
          skill,
          seed,
          config: { ...sampleBoss, attacks: [{ id, label: id }] },
        })),
      ),
    ),
  );
  console.log('Hits taken each time an attack is used, when it is the only attack');
  console.table(
    Object.fromEntries(
      ATTACK_IDS.map((id) => [
        id,
        Object.fromEntries(skills.map((s) => [s, alone[`${id} / ${s}`]?.['hits per attack']])),
      ]),
    ),
  );
}

/** A boss with 3 to 5 random attacks. */
function randomBoss(seed: number, difficulty: Difficulty): BossConfig {
  const rng = new Rng(seed);
  const count = 3 + Math.floor(rng.next() * 3);
  const attacks = rng.shuffle(ATTACK_IDS).slice(0, count);
  return { ...sampleBoss, difficulty, attacks: attacks.map((id) => ({ id, label: id })) };
}

/** Shares the work between all processor cores. */
async function split({ jobs, journeys }: Work): Promise<Done> {
  const threads = availableParallelism();
  const parts = await Promise.all(
    Array.from({ length: threads }, (_, n) => {
      const mine: Work = {
        jobs: jobs.filter((_job, i) => i % threads === n),
        journeys: journeys.filter((_journey, i) => i % threads === n),
      };
      return new Promise<Done>((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: mine });
        worker.once('message', resolve);
        worker.once('error', reject);
      });
    }),
  );
  return {
    results: parts.flatMap((part) => part.results),
    tries: parts.flatMap((part) => part.tries),
  };
}

async function run(jobs: Job[]) {
  const { results } = await split({ jobs, journeys: [] });
  const groups: Record<string, SimulatedPlay[]> = {};
  for (const { group, play } of results) {
    groups[group] ??= [];
    groups[group].push(play);
  }
  const order = [...new Set(jobs.map((job) => job.group))];
  return Object.fromEntries(order.map((group) => [group, summary(groups[group] ?? [])]));
}

function summary(plays: SimulatedPlay[]) {
  const wins = plays.filter((p) => p.outcome === 'win');
  const losses = plays.filter((p) => p.outcome === 'lose');
  const winRate = wins.length / plays.length;
  const hits = plays.reduce((n, p) => n + p.hitsTaken, 0);
  const attacks = plays.reduce(
    (n, p) => n + Object.values(p.attacksSeen).reduce((a, b) => a + b, 0),
    0,
  );
  const seconds = (list: SimulatedPlay[]) =>
    Math.round(median(list.map((p) => p.durationMs)) / 1e3);
  return {
    'wins %': Math.round(winRate * 100),
    'tries to win': winRate > 0 ? Number((1 / winRate).toFixed(1)) : null,
    'win seconds': seconds(wins),
    'loss seconds': seconds(losses),
    'boss left on loss %': Math.round(100 - median(losses.map((p) => p.bossDamagePermille)) / 10),
    'hits per attack': Number((hits / attacks).toFixed(2)),
  };
}

function median(list: number[]): number {
  return list.sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;
}
