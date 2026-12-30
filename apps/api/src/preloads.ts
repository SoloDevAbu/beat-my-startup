import { type GameKind, kindOf, type PublicGame } from '@bms/shared';

/**
 * Tells the browser to fetch the engine of this game together with the web app. Otherwise it finds out
 * about the engine only after the app has loaded and started. The build writes the names of the files
 * into the page, see `apps/web/vite.config.ts`. `pnpm dev` has none.
 */
export function gamePreloads(page: string, { config }: Pick<PublicGame, 'config'>): string {
  const [, json] = /<!--engines (.*?)-->/.exec(page) ?? [];
  if (!json) return '';
  const engines: Record<GameKind, string[]> = JSON.parse(json);
  // Low, because the start screen comes from the app itself.
  return engines[kindOf(config)]
    .map((file) => `<link rel="modulepreload" href="${file}" fetchpriority="low" />`)
    .join('');
}
