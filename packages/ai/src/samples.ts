import type { AiProvider, BossDraft } from '@bms/shared';
import { DEMO_BOSSES } from '@bms/shared/demo';
import { FakeAiProvider } from './fake.ts';
import type { MergeDraft } from './merge/generate.ts';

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

/** The same for merge games. */
export const SAMPLE_MERGES: Readonly<Record<string, MergeDraft>> = {
  'letterbird.example': {
    set: 'email',
    names: [
      'Tiny stamp',
      'Forgotten file',
      'Unread letter',
      'Hungry mailbox',
      'Late reply',
      'Bird on wheels',
      'Birds HQ',
    ],
    introLine: 'You have 4,000 unread letters. Start with one.',
    winLine: 'The inbox is empty. The birds take the day off.',
    loseLine: 'The mailbox burst. Letters everywhere.',
  },
  'taskly.example': {
    set: 'productivity',
    names: [
      'Overdue note',
      'Endless list',
      'Moved meeting',
      'Board of doom',
      'Old projects',
      'Plan for the plan',
      'Nothing to do',
    ],
    introLine: 'One small task. How hard can it be?',
    winLine: 'Every box is ticked. Even the one from 2019.',
    loseLine: 'You added a task to sort your tasks.',
  },
};

/** Gives each sample site its own answer. Other sites get no answer, so they get a pre-written game. */
export function createSampleAi(): AiProvider {
  return {
    generate(request) {
      const answers = request.system.includes('puzzle') ? SAMPLE_MERGES : SAMPLE_ANSWERS;
      const host = Object.keys(answers).find((key) => request.user.includes(`"${key}"`));
      return new FakeAiProvider(JSON.stringify(host ? answers[host] : {})).generate(request);
    },
  };
}
