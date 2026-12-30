import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { PAGE_POLICY } from './security-policy.ts';
import { createTestApi } from './testing.ts';

it('is the same for pages from the Worker and pages from the file server', async () => {
  const api = await createTestApi();
  for (const path of ['/', '/g/nothing', '/api/me', '/my-data/nothing']) {
    const response = await api.browser().request(path);
    expect(response.headers.get('content-security-policy'), path).toBe(PAGE_POLICY);
  }
  const fromWorker = (await api.browser().request('/')).headers;
  const headers = await readFile(new URL('../../web/public/_headers', import.meta.url), 'utf8');
  expect(headers).toContain(`Content-Security-Policy: ${PAGE_POLICY}\n`);
  for (const name of ['strict-transport-security', 'cross-origin-opener-policy']) {
    expect(headers.toLowerCase()).toContain(`${name}: ${fromWorker.get(name)?.toLowerCase()}\n`);
  }
  await api.dispose();
});
