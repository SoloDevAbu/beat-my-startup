import type { MergeConfig, MergeSetId } from './merge.ts';

/** One made-up product for each set of pictures. Import from `@bms/shared/demo-merges`. */
export interface DemoMerge {
  /** What the made-up product is. */
  about: string;
  config: MergeConfig;
}

export const DEMO_MERGES: Readonly<Record<MergeSetId, DemoMerge>> = {
  tasks: {
    about: 'A to-do app',
    config: {
      version: 1,
      productName: 'Duedoodle',
      set: 'tasks',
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
      song: 'clock',
    },
  },
  ai: {
    about: 'An AI helper',
    config: {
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
      song: 'robot',
    },
  },
  music: {
    about: 'A song maker',
    config: {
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
      song: 'blob',
    },
  },
  video: {
    about: 'A video generator',
    config: {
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
      song: 'ghost',
    },
  },
  shop: {
    about: 'An online shop builder',
    config: {
      version: 1,
      productName: 'Cartwheelie',
      set: 'shop',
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
      song: 'kraken',
    },
  },
  general: {
    about: 'Any other startup',
    config: {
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
      song: 'golem',
    },
  },
};
