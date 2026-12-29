import { defineConfig } from 'vitest/config';

// Many tests make a long row of requests to a real local database. On a busy CI runner that can take
// over 5 seconds, Vitest's limit.
export default defineConfig({ test: { testTimeout: 30_000 } });
