import { createDb } from '@bms/db';
import { createApp } from './app.ts';
import { cleanUp } from './clean-up.ts';
import { createServices, type Env, type Services } from './services.ts';

// Created once per Worker instance, because `env` is only available during a request.
let services: Services | undefined;

const app = createApp((env: Env) => {
  services ??= createServices(env);
  return services;
});

export default {
  fetch: app.fetch,
  /** The times are in `wrangler.jsonc`. */
  async scheduled(_event, env) {
    await cleanUp(createDb(env.DB));
  },
} satisfies ExportedHandler<Env>;
