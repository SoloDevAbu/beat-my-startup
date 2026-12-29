import type { AiProvider, BossDraft } from '@bms/shared';
import { DEMO_BOSSES } from '@bms/shared/demo';
import { FakeAiProvider } from './fake.ts';

/**
 * Hand-written answers for the pages in `fixtures/sites`. No AI model wrote these, so they show what a
 * good answer looks like, not what we will get.
 */
export const SAMPLE_ANSWERS: Readonly<Record<string, BossDraft>> = Object.fromEntries(
  DEMO_BOSSES.map(({ sample, config }) => {
    const { version, palette, difficulty, ...draft } = config;
    return [sample, draft];
  }),
);

/** Gives each sample site its own answer. Other sites get no answer, so they get a pre-written boss. */
export function createSampleAi(): AiProvider {
  return {
    generate(request) {
      const host = Object.keys(SAMPLE_ANSWERS).find((key) => request.user.includes(`"${key}"`));
      return new FakeAiProvider(JSON.stringify(host ? SAMPLE_ANSWERS[host] : {})).generate(request);
    },
  };
}
