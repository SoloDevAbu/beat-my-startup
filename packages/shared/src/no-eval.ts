import { config } from 'zod';

/**
 * Zod is faster when it may build code from text. Our Content-Security-Policy forbids that, and the
 * attempt alone is reported as an error in the browser. This must run before any schema is made.
 */
config({ jitless: true });
