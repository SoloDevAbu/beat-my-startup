import { z } from 'zod';
import { arenaIdSchema, bodyIdSchema, difficultySchema, paletteSchema } from './boss.ts';
import { plainText, TEXT_LIMITS } from './text.ts';

/**
 * The second game: things fall into a box, two equal ones become the next better thing, and making
 * the last one wins. Each set of pictures fits one kind of startup. A game picks a set and may give
 * the seven things names of its own.
 */
/**
 * Except for `music` and `general`, each is the slug of a category on Launch Nest, where startups are
 * listed. So the category of a listing picks its set without any guessing.
 */
export const MERGE_SET_IDS = [
  'advertising',
  'ai-agents',
  'ai',
  'ai-automation',
  'ai-image',
  'ai-video',
  'analytics',
  'blockchain',
  'blogging',
  'bookmarking',
  'branding',
  'chrome-extensions',
  'coding',
  'crypto',
  'design',
  'design-resources',
  'developer-tools',
  'directory',
  'education',
  'email',
  'email-marketing',
  'entertainment',
  'figma-plugins',
  'figma-templates',
  'finance',
  'framer-templates',
  'gaming',
  'hiring',
  'icon-sets',
  'image',
  'link-in-bio',
  'marketing',
  'mobile-apps',
  'music',
  'news',
  'newsletter',
  'notion-templates',
  'e-commerce',
  'podcast',
  'productivity',
  'programming-languages',
  'project-management',
  'research',
  'resume-builders',
  'saas',
  'seo',
  'internet-of-things',
  'social-media-management',
  'social-network',
  'ui-kits',
  'vibe-coding',
  'video',
  'video-editing',
  'web-templates',
  'web3',
  'webflow-templates',
  'website-builders',
  'wireframing',
  'general',
] as const;
export const mergeSetIdSchema = z.enum(MERGE_SET_IDS);
export type MergeSetId = z.infer<typeof mergeSetIdSchema>;

/** For the editor. */
export const MERGE_SET_LABELS: Readonly<Record<MergeSetId, string>> = {
  advertising: 'Advertising',
  'ai-agents': 'AI agents',
  ai: 'AI assistants',
  'ai-automation': 'AI automation',
  'ai-image': 'AI images',
  'ai-video': 'AI video',
  analytics: 'Analytics',
  blockchain: 'Blockchain',
  blogging: 'Blogging',
  bookmarking: 'Bookmarking',
  branding: 'Branding',
  'chrome-extensions': 'Browser extensions',
  coding: 'Coding',
  crypto: 'Crypto',
  design: 'Design',
  'design-resources': 'Design resources',
  'developer-tools': 'Developer tools',
  directory: 'Directories',
  education: 'Education',
  email: 'Email',
  'email-marketing': 'Email marketing',
  entertainment: 'Entertainment',
  'figma-plugins': 'Figma plugins',
  'figma-templates': 'Figma templates',
  finance: 'Finance',
  'framer-templates': 'Framer templates',
  gaming: 'Gaming',
  hiring: 'Hiring',
  'icon-sets': 'Icon sets',
  image: 'Images and photos',
  'link-in-bio': 'Link in bio',
  marketing: 'Marketing',
  'mobile-apps': 'Mobile apps',
  music: 'Music',
  news: 'News',
  newsletter: 'Newsletters',
  'notion-templates': 'Notion templates',
  'e-commerce': 'Online shops',
  podcast: 'Podcasts',
  productivity: 'Productivity',
  'programming-languages': 'Programming languages',
  'project-management': 'Project management',
  research: 'Research',
  'resume-builders': 'Resume builders',
  saas: 'SaaS',
  seo: 'SEO',
  'internet-of-things': 'Smart devices',
  'social-media-management': 'Social media',
  'social-network': 'Social networks',
  'ui-kits': 'UI kits',
  'vibe-coding': 'Vibe coding',
  video: 'Video',
  'video-editing': 'Video editing',
  'web-templates': 'Web templates',
  web3: 'Web3',
  'webflow-templates': 'Webflow templates',
  'website-builders': 'Website builders',
  wireframing: 'Wireframing',
  general: 'Anything else',
};

export const MERGE_LEVELS = 7;
/** Short enough for one line on the screen of a phone. */
export const MERGE_NAME_MAX = 20;

const line = plainText(TEXT_LIMITS.line);

export const mergeConfigSchema = z.strictObject({
  /** Boss fights have no `kind`, because they came first. */
  kind: z.literal('merge'),
  version: z.literal(1),
  productName: plainText(TEXT_LIMITS.productName),
  set: mergeSetIdSchema,
  /** From the smallest thing to the one that wins. */
  names: z.array(plainText(MERGE_NAME_MAX)).length(MERGE_LEVELS),
  introLine: line,
  winLine: line,
  loseLine: line,
  palette: paletteSchema,
  /** The place behind the box, shared with the boss fight. */
  arena: arenaIdSchema,
  /** Chooses the music. */
  song: bodyIdSchema,
  difficulty: difficultySchema,
});
export type MergeConfig = z.infer<typeof mergeConfigSchema>;

/** What `@bms/game` measures. The server never takes it from a browser: it plays the moves again. */
export interface MergeStats {
  outcome: 'win' | 'lose';
  score: number;
  /** The best thing that was made, from 1 to `MERGE_LEVELS`. */
  bestLevel: number;
  drops: number;
  durationMs: number;
}

/** One drop: the step it happened in, and where. */
export type MergeMove = readonly [step: number, x: number];

/** A game lasts at most 240 seconds of 60 steps, with 0.45 seconds between two drops. */
const MAX_STEP = 14_400;
const MAX_MOVES = 540;
export const mergeMovesSchema = z
  .array(z.tuple([z.int().min(1).max(MAX_STEP), z.int().min(0).max(360)]))
  .max(MAX_MOVES);
