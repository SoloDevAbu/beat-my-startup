import type { BossConfig } from './boss.ts';

/**
 * The demo games of the site: ten made-up products and their bosses, written by hand. A search found no
 * real product with any of these names. Import from `@bms/shared/demo`.
 */
export interface DemoBoss {
  /** The id in the database. Never change it, or a deployed game turns into another one. */
  id: string;
  slug: string;
  /** What the made-up product is. */
  about: string;
  /** The page in `packages/ai/fixtures/sites` that gets this boss from the fake AI. */
  sample: string;
  config: BossConfig;
}

export const DEMO_BOSSES: readonly DemoBoss[] = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    slug: 'demo',
    about: 'A to-do app',
    sample: 'taskly.example',
    config: {
      version: 1,
      productName: 'Duedoodle',
      bossName: 'The Deadline',
      bossTitle: 'Keeper of overdue tasks',
      body: 'clock',
      arena: 'office',
      prop: 'clock',
      attacks: [
        {
          id: 'aimed-shot',
          label: 'Overdue tasks',
        },
        {
          id: 'rain',
          label: 'Meeting invites',
        },
        {
          id: 'ring-burst',
          label: 'Reminder blast',
        },
        {
          id: 'laser-sweep',
          label: 'Red pen',
        },
      ],
      introLine: 'You said it would be done by Friday.',
      taunts: [
        'Which Friday, exactly?',
        'Who was doing that? Nobody? Perfect.',
        'Your to-do list has a to-do list.',
      ],
      enrageLine: 'It is due TODAY!',
      defeatLine: 'Fine. Extension granted.',
      victoryLine: 'See you next sprint.',
      palette: {
        primary: '#e4572e',
        secondary: '#29335c',
        accent: '#f5f03d',
      },
      difficulty: 'normal',
    },
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    slug: 'spam-phantom',
    about: 'A newsletter tool',
    sample: 'letterbird.example',
    config: {
      version: 1,
      productName: 'Letterwaddle',
      bossName: 'Spam Phantom',
      bossTitle: 'Haunter of the junk folder',
      body: 'ghost',
      arena: 'void',
      prop: 'envelope',
      attacks: [
        {
          id: 'spread-fan',
          label: 'Buzzwords',
        },
        {
          id: 'homing',
          label: 'Unsubscribes',
        },
        {
          id: 'wall-gap',
          label: 'Spam filter',
        },
        {
          id: 'spiral',
          label: 'Reply-all storm',
        },
      ],
      introLine: 'Your newsletter? I buried it next to a prince.',
      taunts: [
        'Great subject line. Nobody saw it.',
        'Opened once. By you. To check it.',
        'I marked your best issue as junk.',
      ],
      enrageLine: 'LAST CHANCE! FINAL NOTICE! ACT NOW!',
      defeatLine: 'Straight to the inbox? How rude.',
      victoryLine: 'Moved to junk. Rest well.',
      palette: {
        primary: '#1d84f5',
        secondary: '#f9c718',
        accent: '#6f3df5',
      },
      difficulty: 'normal',
    },
  },
  {
    id: '00000000-0000-4000-8000-000000000003',
    slug: 'the-late-payer',
    about: 'Invoicing for freelancers',
    sample: 'coinpilot.example',
    config: {
      version: 1,
      productName: 'Invoicicle',
      bossName: 'The Late Payer',
      bossTitle: 'Net 30, net 60, net never',
      body: 'golem',
      arena: 'market',
      prop: 'coin',
      attacks: [
        {
          id: 'bouncer',
          label: 'Bounced checks',
        },
        {
          id: 'minefield',
          label: 'Lost receipts',
        },
        {
          id: 'aimed-shot',
          label: 'Tiny deductions',
        },
        {
          id: 'shockwave',
          label: 'Tax season',
        },
      ],
      introLine: 'Invoice? What invoice? Send it again.',
      taunts: [
        'Accounting is on holiday. Since March.',
        'The payment is in the mail. By snail.',
        'Can you add a purchase order number?',
      ],
      enrageLine: 'I will pay you in EXPOSURE!',
      defeatLine: 'All right, all right. Paid in full.',
      victoryLine: 'Let us circle back next quarter.',
      palette: {
        primary: '#0b6e4f',
        secondary: '#fa9f42',
        accent: '#3da5f5',
      },
      difficulty: 'normal',
    },
  },
  {
    id: '00000000-0000-4000-8000-000000000004',
    slug: 'friday-deploy',
    about: 'Release notes for developers',
    sample: 'shiplog.example',
    config: {
      version: 1,
      productName: 'Shipsputter',
      bossName: 'Friday Deploy',
      bossTitle: 'It worked on my machine',
      body: 'robot',
      arena: 'server-room',
      prop: 'bug',
      attacks: [
        {
          id: 'spread-fan',
          label: 'Merge conflicts',
        },
        {
          id: 'laser-sweep',
          label: 'Stack trace',
        },
        {
          id: 'homing',
          label: 'Flaky tests',
        },
        {
          id: 'charge',
          label: 'Hotfix rush',
        },
        {
          id: 'spiral',
          label: 'Infinite loop',
        },
      ],
      introLine: 'It is 4:59 pm. Ship it. What could go wrong?',
      taunts: [
        'The logs? I turned those off.',
        'It is only a one-line change.',
        'Your users found it first.',
      ],
      enrageLine: 'Straight to PRODUCTION!',
      defeatLine: 'Rolled back... so cleanly...',
      victoryLine: 'Works for me. Ticket closed.',
      palette: {
        primary: '#b6f22e',
        secondary: '#6e44ff',
        accent: '#3df548',
      },
      difficulty: 'normal',
    },
  },
  {
    id: '00000000-0000-4000-8000-000000000005',
    slug: 'the-sticky-note',
    about: 'A password manager',
    sample: 'nachtwacht.example',
    config: {
      version: 1,
      productName: 'Keywumpus',
      bossName: 'The Sticky Note',
      bossTitle: 'Holder of every password',
      body: 'spider',
      arena: 'rooftop',
      prop: 'lock',
      attacks: [
        {
          id: 'wall-gap',
          label: 'Locked out',
        },
        {
          id: 'ring-burst',
          label: 'Reset emails',
        },
        {
          id: 'homing',
          label: 'Phishing hooks',
        },
        {
          id: 'minefield',
          label: 'Old logins',
        },
      ],
      introLine: 'I am under the keyboard. I am always there.',
      taunts: [
        'Password1! A classic. Never change.',
        'Forgot it again? I did not.',
        'Everyone in the office has read me.',
      ],
      enrageLine: 'Too many attempts! Try again NEVER!',
      defeatLine: 'My glue... it does not stick any more.',
      victoryLine: 'Your password expired. So did you.',
      palette: {
        primary: '#183a5e',
        secondary: '#e0b03a',
        accent: '#6e3df5',
      },
      difficulty: 'normal',
    },
  },
  {
    id: '00000000-0000-4000-8000-000000000006',
    slug: 'the-lost-cart',
    about: 'A shop for handmade candles',
    sample: 'cozycart.example',
    config: {
      version: 1,
      productName: 'Wobblewick',
      bossName: 'The Lost Cart',
      bossTitle: 'Full of candles, never paid',
      body: 'ghost',
      arena: 'market',
      prop: 'box',
      attacks: [
        {
          id: 'rain',
          label: 'Falling parcels',
        },
        {
          id: 'bouncer',
          label: 'Returns',
        },
        {
          id: 'charge',
          label: 'Runaway cart',
        },
        {
          id: 'shockwave',
          label: 'Shipping costs',
        },
      ],
      introLine: 'I had six candles in here. Then they left.',
      taunts: [
        'Just looking, thanks.',
        'Is it handmade? Can a machine make it?',
        'Create an account to dodge.',
      ],
      enrageLine: 'Shipping costs MORE than the mug!',
      defeatLine: 'Order confirmed. I feel so light.',
      victoryLine: 'Saved for later. Much later.',
      palette: {
        primary: '#d6336c',
        secondary: '#20c997',
        accent: '#f5873d',
      },
      difficulty: 'normal',
    },
  },
  {
    id: '00000000-0000-4000-8000-000000000007',
    slug: 'noise-hydra',
    about: 'A focus timer',
    sample: 'hushdesk.example',
    config: {
      version: 1,
      productName: 'Hushmuffin',
      bossName: 'Noise Hydra',
      bossTitle: 'Many heads, all of them talking',
      body: 'hydra',
      arena: 'office',
      prop: 'chat',
      attacks: [
        {
          id: 'aimed-shot',
          label: 'Quick questions',
        },
        {
          id: 'spread-fan',
          label: 'Group chats',
        },
        {
          id: 'ring-burst',
          label: 'Ringtones',
        },
        {
          id: 'spiral',
          label: 'Endless calls',
        },
      ],
      introLine: 'Shhh? I have never heard of it.',
      taunts: [
        'Got a minute? I need forty.',
        'You are on mute. I am not.',
        'Ping. Ping. Did you see my ping?',
      ],
      enrageLine: 'EVERYBODY TALK AT ONCE!',
      defeatLine: 'So this is what quiet sounds like.',
      victoryLine: 'Let us hop on a quick call.',
      palette: {
        primary: '#d9c426',
        secondary: '#392a6f',
        accent: '#81f53d',
      },
      difficulty: 'normal',
    },
  },
  {
    id: '00000000-0000-4000-8000-000000000008',
    slug: 'verb-kraken',
    about: 'A language course',
    sample: 'lingoloop.example',
    config: {
      version: 1,
      productName: 'Lingomoose',
      bossName: 'Verb Kraken',
      bossTitle: 'Irregular in every tense',
      body: 'kraken',
      arena: 'rooftop',
      prop: 'paper',
      attacks: [
        {
          id: 'rain',
          label: 'Flash cards',
        },
        {
          id: 'homing',
          label: 'False friends',
        },
        {
          id: 'laser-sweep',
          label: 'Red ink',
        },
        {
          id: 'wall-gap',
          label: 'Pop quiz',
        },
      ],
      introLine: 'I go, I went, you will be gone.',
      taunts: [
        'Is a table a he or a she? Quick!',
        'You knew this word yesterday.',
        'Ten minutes a day? I have eight arms.',
      ],
      enrageLine: 'SUBJUNCTIVE MOOD! VERY BAD MOOD!',
      defeatLine: 'Ay. You even rolled the R.',
      victoryLine: 'Repeat after me: ouch.',
      palette: {
        primary: '#ff9f1c',
        secondary: '#2ec4b6',
        accent: '#b9f53d',
      },
      difficulty: 'normal',
    },
  },
  {
    id: '00000000-0000-4000-8000-000000000009',
    slug: 'the-no-show',
    about: 'Bookings for restaurants',
    sample: 'tablenest.example',
    config: {
      version: 1,
      productName: 'Tablewhistle',
      bossName: 'The No-Show',
      bossTitle: 'Table for eight, seen by nobody',
      body: 'blob',
      arena: 'workshop',
      prop: 'cloud',
      attacks: [
        {
          id: 'spread-fan',
          label: 'Empty chairs',
        },
        {
          id: 'bouncer',
          label: 'Dinner rolls',
        },
        {
          id: 'rain',
          label: 'Rainy Tuesday',
        },
        {
          id: 'shockwave',
          label: 'Kitchen rush',
        },
      ],
      introLine: 'We are five minutes away. We are not.',
      taunts: [
        'Can you squeeze in eleven more?',
        'I also booked across the street.',
        'I am allergic to showing up.',
      ],
      enrageLine: 'Party of FORTY! No reservation!',
      defeatLine: 'You sent a reminder. I had to come.',
      victoryLine: 'Keep the table. I might come. I will not.',
      palette: {
        primary: '#5f0f40',
        secondary: '#fb8b24',
        accent: '#aef53d',
      },
      difficulty: 'normal',
    },
  },
  {
    id: '00000000-0000-4000-8000-000000000010',
    slug: 'the-vanity-metric',
    about: 'Website statistics',
    sample: 'pulseboard.example',
    config: {
      version: 1,
      productName: 'Graphgoblin',
      bossName: 'The Vanity Metric',
      bossTitle: 'It only ever goes up',
      body: 'golem',
      arena: 'void',
      prop: 'chart',
      attacks: [
        {
          id: 'aimed-shot',
          label: 'Bad averages',
        },
        {
          id: 'ring-burst',
          label: 'Pie charts',
        },
        {
          id: 'laser-sweep',
          label: 'Trend line',
        },
        {
          id: 'charge',
          label: 'Traffic spike',
        },
        {
          id: 'minefield',
          label: 'Empty dashboards',
        },
      ],
      introLine: 'Fifty charts, and every one of them loves you.',
      taunts: [
        'This number went up. Do not ask which.',
        'I made the axis start at 98.',
        'Let us track how often we track.',
      ],
      enrageLine: 'EVERY number is a KEY number!',
      defeatLine: 'Only five numbers? I feel empty.',
      victoryLine: 'Down 100 percent. That one is you.',
      palette: {
        primary: '#8c28bd',
        secondary: '#1fad96',
        accent: '#f53da7',
      },
      difficulty: 'normal',
    },
  },
];
