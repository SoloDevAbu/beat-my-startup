import { MERGE_SET_IDS, type MergeSetId } from './merge.ts';
import type { MergeSet } from './merge-art.ts';

/**
 * Loads one set, so that a player downloads only the pictures of the game they play. A test checks
 * every file against `mergeSetSchema`. Import from `@bms/shared/merge-sets`.
 */
const FILES: Readonly<Record<MergeSetId, () => Promise<{ default: unknown }>>> = {
  advertising: () => import('./merge-sets/advertising.json', { with: { type: 'json' } }),
  'ai-agents': () => import('./merge-sets/ai-agents.json', { with: { type: 'json' } }),
  ai: () => import('./merge-sets/ai.json', { with: { type: 'json' } }),
  'ai-automation': () => import('./merge-sets/ai-automation.json', { with: { type: 'json' } }),
  'ai-image': () => import('./merge-sets/ai-image.json', { with: { type: 'json' } }),
  'ai-video': () => import('./merge-sets/ai-video.json', { with: { type: 'json' } }),
  analytics: () => import('./merge-sets/analytics.json', { with: { type: 'json' } }),
  blockchain: () => import('./merge-sets/blockchain.json', { with: { type: 'json' } }),
  blogging: () => import('./merge-sets/blogging.json', { with: { type: 'json' } }),
  bookmarking: () => import('./merge-sets/bookmarking.json', { with: { type: 'json' } }),
  branding: () => import('./merge-sets/branding.json', { with: { type: 'json' } }),
  'chrome-extensions': () =>
    import('./merge-sets/chrome-extensions.json', { with: { type: 'json' } }),
  coding: () => import('./merge-sets/coding.json', { with: { type: 'json' } }),
  crypto: () => import('./merge-sets/crypto.json', { with: { type: 'json' } }),
  design: () => import('./merge-sets/design.json', { with: { type: 'json' } }),
  'design-resources': () =>
    import('./merge-sets/design-resources.json', { with: { type: 'json' } }),
  'developer-tools': () => import('./merge-sets/developer-tools.json', { with: { type: 'json' } }),
  directory: () => import('./merge-sets/directory.json', { with: { type: 'json' } }),
  education: () => import('./merge-sets/education.json', { with: { type: 'json' } }),
  email: () => import('./merge-sets/email.json', { with: { type: 'json' } }),
  'email-marketing': () => import('./merge-sets/email-marketing.json', { with: { type: 'json' } }),
  entertainment: () => import('./merge-sets/entertainment.json', { with: { type: 'json' } }),
  'figma-plugins': () => import('./merge-sets/figma-plugins.json', { with: { type: 'json' } }),
  'figma-templates': () => import('./merge-sets/figma-templates.json', { with: { type: 'json' } }),
  finance: () => import('./merge-sets/finance.json', { with: { type: 'json' } }),
  'framer-templates': () =>
    import('./merge-sets/framer-templates.json', { with: { type: 'json' } }),
  gaming: () => import('./merge-sets/gaming.json', { with: { type: 'json' } }),
  hiring: () => import('./merge-sets/hiring.json', { with: { type: 'json' } }),
  'icon-sets': () => import('./merge-sets/icon-sets.json', { with: { type: 'json' } }),
  image: () => import('./merge-sets/image.json', { with: { type: 'json' } }),
  'link-in-bio': () => import('./merge-sets/link-in-bio.json', { with: { type: 'json' } }),
  marketing: () => import('./merge-sets/marketing.json', { with: { type: 'json' } }),
  'mobile-apps': () => import('./merge-sets/mobile-apps.json', { with: { type: 'json' } }),
  music: () => import('./merge-sets/music.json', { with: { type: 'json' } }),
  news: () => import('./merge-sets/news.json', { with: { type: 'json' } }),
  newsletter: () => import('./merge-sets/newsletter.json', { with: { type: 'json' } }),
  'notion-templates': () =>
    import('./merge-sets/notion-templates.json', { with: { type: 'json' } }),
  'e-commerce': () => import('./merge-sets/e-commerce.json', { with: { type: 'json' } }),
  podcast: () => import('./merge-sets/podcast.json', { with: { type: 'json' } }),
  productivity: () => import('./merge-sets/productivity.json', { with: { type: 'json' } }),
  'programming-languages': () =>
    import('./merge-sets/programming-languages.json', { with: { type: 'json' } }),
  'project-management': () =>
    import('./merge-sets/project-management.json', { with: { type: 'json' } }),
  research: () => import('./merge-sets/research.json', { with: { type: 'json' } }),
  'resume-builders': () => import('./merge-sets/resume-builders.json', { with: { type: 'json' } }),
  saas: () => import('./merge-sets/saas.json', { with: { type: 'json' } }),
  seo: () => import('./merge-sets/seo.json', { with: { type: 'json' } }),
  'internet-of-things': () =>
    import('./merge-sets/internet-of-things.json', { with: { type: 'json' } }),
  'social-media-management': () =>
    import('./merge-sets/social-media-management.json', { with: { type: 'json' } }),
  'social-network': () => import('./merge-sets/social-network.json', { with: { type: 'json' } }),
  'ui-kits': () => import('./merge-sets/ui-kits.json', { with: { type: 'json' } }),
  'vibe-coding': () => import('./merge-sets/vibe-coding.json', { with: { type: 'json' } }),
  video: () => import('./merge-sets/video.json', { with: { type: 'json' } }),
  'video-editing': () => import('./merge-sets/video-editing.json', { with: { type: 'json' } }),
  'web-templates': () => import('./merge-sets/web-templates.json', { with: { type: 'json' } }),
  web3: () => import('./merge-sets/web3.json', { with: { type: 'json' } }),
  'webflow-templates': () =>
    import('./merge-sets/webflow-templates.json', { with: { type: 'json' } }),
  'website-builders': () =>
    import('./merge-sets/website-builders.json', { with: { type: 'json' } }),
  wireframing: () => import('./merge-sets/wireframing.json', { with: { type: 'json' } }),
  general: () => import('./merge-sets/general.json', { with: { type: 'json' } }),
};

export const loadMergeSet = async (id: MergeSetId): Promise<MergeSet> =>
  (await FILES[id]()).default as MergeSet;

/** Only for the server. A browser needs one set at a time. */
export const loadAllMergeSets = (): Promise<MergeSet[]> =>
  Promise.all(MERGE_SET_IDS.map(loadMergeSet));
