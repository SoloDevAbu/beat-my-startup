import type { GameConfig } from '@bms/shared';
import { DEMO_BOSSES } from '@bms/shared/demo';
import { demoMerge, demoMergeId, demoMergeSlug } from '@bms/shared/demo-merges';
import { loadAllMergeSets } from '@bms/shared/merge-sets';

export interface DemoGame {
  id: string;
  slug: string;
  config: GameConfig;
}

/** The bosses of made-up products, and a merge game for every kind of startup. */
export async function allDemoGames(): Promise<DemoGame[]> {
  const merges = (await loadAllMergeSets()).map((set) => ({
    id: demoMergeId(set.id),
    slug: demoMergeSlug(set.id),
    config: demoMerge(set),
  }));
  return [...DEMO_BOSSES, ...merges];
}

const text = (value: string) => `'${value.replaceAll("'", "''")}'`;

/**
 * Adds or updates the demo games. A game that did not change keeps its revision, because a new one
 * makes social networks load its picture again. A game that an admin took down stays down.
 */
export function demoGamesSql(now: number, demos: readonly DemoGame[]): string {
  const rows = demos.map(({ id, slug, config }) => {
    const host = `${config.productName.toLowerCase().replaceAll(' ', '-')}.example`;
    const values = [id, slug, `https://${host}/`, host, JSON.stringify(config)];
    return `(${values.map(text).join(', ')}, 'published', 1, ${now}, ${now})`;
  });
  return `INSERT INTO games
  (id, slug, site_url, site_key, config, status, official, created_at, updated_at)
  VALUES ${rows.join(',\n')}
  ON CONFLICT (id) DO UPDATE SET slug = excluded.slug, site_url = excluded.site_url,
    site_key = excluded.site_key, config = excluded.config, updated_at = excluded.updated_at,
    revision = revision + 1
  WHERE config <> excluded.config OR slug <> excluded.slug OR site_url <> excluded.site_url;`;
}
