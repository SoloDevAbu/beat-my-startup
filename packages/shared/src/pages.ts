/**
 * The pages that search engines may list, apart from games. The server puts these texts into the page,
 * and the web app uses the titles when people move between pages.
 */
export const SITE_PAGES: Readonly<Record<string, { title: string; description: string }>> = {
  '/': {
    title: 'Turn your startup into a game | Beat My Startup',
    description:
      'Paste your website and get a playable boss fight or merge puzzle about your product. Free, and you need no login to start.',
  },
  '/featured': {
    title: 'Games of the week | Beat My Startup',
    description: 'The startup games that people play the most this week.',
  },
  '/leaderboard': {
    title: 'Hardest games | Beat My Startup',
    description: 'The startup games that beat the most players this week.',
  },
  '/pricing': {
    title: 'Pricing | Beat My Startup',
    description:
      'Making a game is free. Pay for a prize code, an email list, no branding, or a game on your own site.',
  },
  '/privacy': {
    title: 'Privacy | Beat My Startup',
    description: 'What Beat My Startup saves about makers and players, why, and for how long.',
  },
  '/terms': {
    title: 'Terms | Beat My Startup',
    description: 'The rules for making, sharing and playing games on Beat My Startup.',
  },
  '/remove': {
    title: 'Remove my site | Beat My Startup',
    description: 'Is there a game about your website that you do not want? Ask us to take it down.',
  },
};
