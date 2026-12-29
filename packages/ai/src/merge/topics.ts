import type { MergeSetId } from '@bms/shared';

export interface MergeTopic {
  set: Exclude<MergeSetId, 'general'>;
  /** Whole words and their plurals. A "*" at the end allows any ending. */
  keywords: readonly string[];
}

/**
 * How we recognize the kind of a startup, from the category it was listed under or from its website.
 * When two fit equally well, the first one wins, so the special ones come before the broad ones.
 */
export const MERGE_TOPICS: readonly MergeTopic[] = [
  {
    set: 'music',
    keywords: [
      ...['music', 'song', 'audio', 'podcast*', 'playlist', 'beat maker', 'melody', 'melodies'],
      ...[
        'singer',
        'band',
        'album',
        'lyric',
        'voiceover',
        'soundtrack',
        'musician',
        'sound effect',
      ],
    ],
  },
  {
    set: 'video',
    keywords: [
      ...['video', 'film', 'movie', 'animation', 'subtitle', 'footage', 'youtube', 'tiktok'],
      ...['reel', 'streaming', 'screen record*', 'vlog*', 'storyboard'],
    ],
  },
  {
    set: 'shop',
    keywords: [
      ...[
        'shop*',
        'e-commerce',
        'ecommerce',
        'online store',
        'storefront',
        'marketplace',
        'retail*',
      ],
      ...['checkout', 'cart', 'merchant', 'dropship*', 'seller', 'inventory', 'order fulfil*'],
    ],
  },
  {
    set: 'tasks',
    keywords: [
      ...['task', 'to-do', 'todo', 'productiv*', 'project management', 'checklist', 'deadline'],
      ...['calendar', 'schedul*', 'reminder', 'kanban', 'note-taking', 'notes', 'planner'],
      ...['time tracking', 'workspace', 'habit'],
    ],
  },
  {
    set: 'ai',
    keywords: [
      ...['ai', 'artificial intelligence', 'machine learning', 'llm', 'gpt', 'chatbot', 'copilot'],
      ...['ai agent', 'neural', 'prompt', 'assistant', 'automation'],
    ],
  },
];
