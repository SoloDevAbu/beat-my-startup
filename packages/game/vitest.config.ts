import { defineConfig } from 'vitest/config';

// Many tests simulate whole fights, which take over 5 seconds, Vitest's limit, on a busy CI runner.
export default defineConfig({ test: { testTimeout: 30_000 } });
