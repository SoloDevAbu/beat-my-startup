import { readdir, readFile } from 'node:fs/promises';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';

const MIGRATIONS = new URL('../migrations/', import.meta.url);

/** An empty local D1 database with every migration applied. Import from `@bms/db/testing`. */
export async function createTestD1() {
  const miniflare = new Miniflare(
    convertV4MiniflareOptions({ modules: true, script: 'export default {}', d1Databases: ['DB'] }),
  );
  const d1 = (await miniflare.getD1Database('DB')) as unknown as D1Database;
  const files = (await readdir(MIGRATIONS)).filter((name) => name.endsWith('.sql')).sort();
  for (const file of files) {
    const sql = await readFile(new URL(file, MIGRATIONS), 'utf8');
    for (const statement of sql.split('--> statement-breakpoint')) {
      await d1.prepare(statement).run();
    }
  }
  return { d1, dispose: () => miniflare.dispose() };
}
