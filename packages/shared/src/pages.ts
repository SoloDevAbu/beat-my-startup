/**
 * The pages that search engines may list, apart from games. The server puts these texts into the page,
 * and the web app uses the titles when people move between pages.
 */
export const SITE_PAGES: Readonly<Record<string, { title: string; description: string }>> = {
  '/': {
    title: 'Turn your startup into a boss fight | Beat My Startup',
    description:
      'Paste your website and get a playable pixel-art boss fight about your product. Free, and you need no login to start.',
  },
  '/featured': {
    title: 'Bosses of the week | Beat My Startup',
    description: 'The startup bosses that people fight the most this week.',
  },
  '/leaderboard': {
    title: 'Hardest bosses | Beat My Startup',
    description: 'The startup bosses that beat the most players this week.',
  },
  '/pricing': {
    title: 'Pricing | Beat My Startup',
    description:
      'Making a boss is free. Pay for a prize code, an email list, no branding, or a boss on your own site.',
  },
  '/privacy': {
    title: 'Privacy | Beat My Startup',
    description: 'What Beat My Startup saves about makers and players, why, and for how long.',
  },
  '/terms': {
    title: 'Terms | Beat My Startup',
    description: 'The rules for making, sharing and playing boss fights on Beat My Startup.',
  },
  '/remove': {
    title: 'Remove my site | Beat My Startup',
    description: 'Is there a boss about your website that you do not want? Ask us to take it down.',
  },
};
