import { createApp } from './app.ts';
import { createServices, type Env, type Services } from './services.ts';

// Created once per Worker instance, because `env` is only available during a request.
let services: Services | undefined;

export default createApp((env: Env) => {
  services ??= createServices(env);
  return services;
});
