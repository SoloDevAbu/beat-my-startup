import { readFileSync } from 'node:fs';

/** The part of `apps/api/wrangler.jsonc` for "staging" or "production". */
export function readDeploySettings(target: string): { vars: { APP_ORIGIN: string } } {
  // The file is JSON with comments on lines of their own.
  const text = readFileSync('apps/api/wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, '');
  const { env } = JSON.parse(text);
  if (!Object.hasOwn(env, target)) {
    throw new Error(`Unknown target "${target}". Use one of: ${Object.keys(env).join(', ')}`);
  }
  return env[target];
}
