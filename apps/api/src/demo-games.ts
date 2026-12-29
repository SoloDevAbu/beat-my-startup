import { DEMO_BOSSES } from '@bms/shared/demo';

const text = (value: string) => `'${value.replaceAll("'", "''")}'`;

/**
 * Adds or updates the demo games. A game that did not change keeps its revision, because a new one
 * makes social networks load its picture again. A game that an admin took down stays down.
 */
export function demoGamesSql(now: number, bosses = DEMO_BOSSES): string {
  const rows = bosses.map(({ id, slug, config }) => {
    const host = `${config.productName.toLowerCase()}.example`;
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
