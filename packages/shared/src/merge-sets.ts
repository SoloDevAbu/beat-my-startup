import { MERGE_SET_IDS, type MergeSetId } from './merge.ts';
import type { MergeSet } from './merge-art.ts';

/**
 * Loads one set, so that a player downloads only the pictures of the game they play. A test checks
 * every file against `mergeSetSchema`. Import from `@bms/shared/merge-sets`.
 */
const FILES: Readonly<Record<MergeSetId, () => Promise<{ default: unknown }>>> = {
  advertising: () => import('./merge-sets/advertising.json'),
  'ai-agents': () => import('./merge-sets/ai-agents.json'),
  ai: () => import('./merge-sets/ai.json'),
  'ai-automation': () => import('./merge-sets/ai-automation.json'),
  'ai-image': () => import('./merge-sets/ai-image.json'),
  'ai-video': () => import('./merge-sets/ai-video.json'),
  analytics: () => import('./merge-sets/analytics.json'),
  blockchain: () => import('./merge-sets/blockchain.json'),
  blogging: () => import('./merge-sets/blogging.json'),
  bookmarking: () => import('./merge-sets/bookmarking.json'),
  branding: () => import('./merge-sets/branding.json'),
  'chrome-extensions': () => import('./merge-sets/chrome-extensions.json'),
  coding: () => import('./merge-sets/coding.json'),
  crypto: () => import('./merge-sets/crypto.json'),
  design: () => import('./merge-sets/design.json'),
  'design-resources': () => import('./merge-sets/design-resources.json'),
  'developer-tools': () => import('./merge-sets/developer-tools.json'),
  directory: () => import('./merge-sets/directory.json'),
  education: () => import('./merge-sets/education.json'),
  email: () => import('./merge-sets/email.json'),
  'email-marketing': () => import('./merge-sets/email-marketing.json'),
  entertainment: () => import('./merge-sets/entertainment.json'),
  'figma-plugins': () => import('./merge-sets/figma-plugins.json'),
  'figma-templates': () => import('./merge-sets/figma-templates.json'),
  finance: () => import('./merge-sets/finance.json'),
  'framer-templates': () => import('./merge-sets/framer-templates.json'),
  gaming: () => import('./merge-sets/gaming.json'),
  hiring: () => import('./merge-sets/hiring.json'),
  'icon-sets': () => import('./merge-sets/icon-sets.json'),
  image: () => import('./merge-sets/image.json'),
  'link-in-bio': () => import('./merge-sets/link-in-bio.json'),
  marketing: () => import('./merge-sets/marketing.json'),
  'mobile-apps': () => import('./merge-sets/mobile-apps.json'),
  music: () => import('./merge-sets/music.json'),
  news: () => import('./merge-sets/news.json'),
  newsletter: () => import('./merge-sets/newsletter.json'),
  'notion-templates': () => import('./merge-sets/notion-templates.json'),
  'e-commerce': () => import('./merge-sets/e-commerce.json'),
  podcast: () => import('./merge-sets/podcast.json'),
  productivity: () => import('./merge-sets/productivity.json'),
  'programming-languages': () => import('./merge-sets/programming-languages.json'),
  'project-management': () => import('./merge-sets/project-management.json'),
  research: () => import('./merge-sets/research.json'),
  'resume-builders': () => import('./merge-sets/resume-builders.json'),
  saas: () => import('./merge-sets/saas.json'),
  seo: () => import('./merge-sets/seo.json'),
  'internet-of-things': () => import('./merge-sets/internet-of-things.json'),
  'social-media-management': () => import('./merge-sets/social-media-management.json'),
  'social-network': () => import('./merge-sets/social-network.json'),
  'ui-kits': () => import('./merge-sets/ui-kits.json'),
  'vibe-coding': () => import('./merge-sets/vibe-coding.json'),
  video: () => import('./merge-sets/video.json'),
  'video-editing': () => import('./merge-sets/video-editing.json'),
  'web-templates': () => import('./merge-sets/web-templates.json'),
  web3: () => import('./merge-sets/web3.json'),
  'webflow-templates': () => import('./merge-sets/webflow-templates.json'),
  'website-builders': () => import('./merge-sets/website-builders.json'),
  wireframing: () => import('./merge-sets/wireframing.json'),
  general: () => import('./merge-sets/general.json'),
};

export const loadMergeSet = async (id: MergeSetId): Promise<MergeSet> =>
  (await FILES[id]()).default as MergeSet;

/** Only for the server. A browser needs one set at a time. */
export const loadAllMergeSets = (): Promise<MergeSet[]> =>
  Promise.all(MERGE_SET_IDS.map(loadMergeSet));
