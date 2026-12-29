import { MERGE_SET_IDS, MERGE_SET_LABELS, type MergeConfig, type MergeSetId } from './merge.ts';
import type { MergeSet } from './merge-art.ts';

/** Made-up products for a few of the sets of pictures. Import from `@bms/shared/demo-merges`. */
export interface DemoMerge {
  /** What the made-up product is. */
  about: string;
  config: MergeConfig;
}

export const DEMO_MERGES = {
  productivity: {
    about: 'A to-do app',
    config: {
      kind: 'merge',
      version: 1,
      productName: 'Duedoodle',
      set: 'productivity',
      names: [
        'Sticky note',
        'Checklist',
        'Calendar',
        'Project board',
        'Filing cabinet',
        'Master plan',
        'Inbox Zero',
      ],
      introLine: 'It started with one sticky note.',
      winLine: 'Nothing left to do. Now what?',
      loseLine: 'Buried in sticky notes. Again.',
      palette: { primary: '#e4572e', secondary: '#29335c', accent: '#f5f03d' },
      arena: 'office',
      difficulty: 'normal',
      song: 'clock',
    },
  },
  ai: {
    about: 'An AI helper',
    config: {
      kind: 'merge',
      version: 1,
      productName: 'Promptoodle',
      set: 'ai',
      names: [
        'Spark',
        'Chat bubble',
        'Microchip',
        'Tiny robot',
        'Server rack',
        'Robot boss',
        'Giant brain',
      ],
      introLine: 'It only needs a little more data.',
      winLine: 'It is alive, and it wrote you a poem.',
      loseLine: 'Out of memory. Have you tried a bigger box?',
      palette: { primary: '#18b89a', secondary: '#1b3a4b', accent: '#ffb347' },
      arena: 'server-room',
      difficulty: 'normal',
      song: 'robot',
    },
  },
  music: {
    about: 'A song maker',
    config: {
      kind: 'merge',
      version: 1,
      productName: 'Hummingbox',
      set: 'music',
      names: [
        'Music note',
        'Headphones',
        'Microphone',
        'Guitar',
        'Drum kit',
        'Gold record',
        'Sold-out show',
      ],
      introLine: 'Every hit starts with one hum.',
      winLine: 'Encore! The neighbors love it. Mostly.',
      loseLine: 'Too loud. The neighbors called.',
      palette: { primary: '#f04e78', secondary: '#4a1f3d', accent: '#ffd166' },
      arena: 'rooftop',
      difficulty: 'normal',
      song: 'blob',
    },
  },
  video: {
    about: 'A video generator',
    config: {
      kind: 'merge',
      version: 1,
      productName: 'Clipsicle',
      set: 'video',
      names: [
        'Single frame',
        'Film reel',
        'Clapperboard',
        'Camera',
        'Popcorn',
        'Big screen',
        'Movie premiere',
      ],
      introLine: 'One frame down. Only 100,000 to go.',
      winLine: 'Standing ovation, and nobody skipped the intro.',
      loseLine: 'Rendering failed at 99%.',
      palette: { primary: '#3d9be9', secondary: '#232b52', accent: '#ff7b54' },
      arena: 'void',
      difficulty: 'normal',
      song: 'ghost',
    },
  },
  'e-commerce': {
    about: 'An online shop builder',
    config: {
      kind: 'merge',
      version: 1,
      productName: 'Cartwheelie',
      set: 'e-commerce',
      names: [
        'Price tag',
        'Shopping bag',
        'Delivery box',
        'Shopping cart',
        'Corner shop',
        'Delivery truck',
        'Megastore',
      ],
      introLine: 'Your first sale was to your mom.',
      winLine: 'Mom is very proud. So is the bank.',
      loseLine: 'Out of shelf space. Everything must go!',
      palette: { primary: '#f2a541', secondary: '#1f4d3a', accent: '#fff07c' },
      arena: 'market',
      difficulty: 'normal',
      song: 'kraken',
    },
  },
  general: {
    about: 'Any other startup',
    config: {
      kind: 'merge',
      version: 1,
      productName: 'Garagely',
      set: 'general',
      names: [
        'Idea',
        'Coffee',
        'Laptop',
        'Office chair',
        'First office',
        'Money bag',
        'Rocket launch',
      ],
      introLine: 'It is just an idea. For now.',
      winLine: 'To the moon! Please return the chair.',
      loseLine: 'Too many ideas, not enough garage.',
      palette: { primary: '#ff6b4a', secondary: '#3b3054', accent: '#7fe7dc' },
      arena: 'workshop',
      difficulty: 'normal',
      song: 'golem',
    },
  },
} satisfies Readonly<Partial<Record<MergeSetId, DemoMerge>>>;

const PALETTES = Object.values(DEMO_MERGES).map(({ config }) => config.palette);

export const demoMergeSlug = (id: MergeSetId) => `demo-merge-${id}`;

/** The ids of demo puzzles start with this. A maker's game has a random one, so the two never meet. */
export const DEMO_MERGE_ID = '00000000-0000-4000-8001-';

/** Always the same for a set, also when others are added, so that a deployed game stays itself. */
export function demoMergeId(id: MergeSetId): string {
  let hash = 7;
  // Stays below 2^48, which is the 12 digits at the end of an id.
  for (const letter of id) hash = (hash * 257 + letter.charCodeAt(0)) % 0xffff_ffff_ffc5;
  return DEMO_MERGE_ID + hash.toString(16).padStart(12, '0');
}

export const isDemoMerge = (gameId: string) => gameId.startsWith(DEMO_MERGE_ID);

/** The game that anyone can play for a kind of startup, with the words of its set. */
export function demoMerge(set: MergeSet): MergeConfig {
  const { id, items, introLine, winLine, loseLine, arena, song } = set;
  const palette = PALETTES[MERGE_SET_IDS.indexOf(id) % PALETTES.length];
  return {
    ...DEMO_MERGES.general.config,
    ...(palette && { palette }),
    ...{ set: id, names: items.map(({ name }) => name), introLine, winLine, loseLine, arena, song },
    productName: id === 'general' ? 'Any Startup' : MERGE_SET_LABELS[id],
  };
}
