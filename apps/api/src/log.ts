import { DrizzleQueryError } from 'drizzle-orm';

/** A failed query names its values, such as emails and prize codes, and those must not be in a log. */
export function logError(error: unknown) {
  if (error instanceof DrizzleQueryError)
    console.error(`Failed query: ${error.query}`, error.cause);
  else console.error(error);
}
