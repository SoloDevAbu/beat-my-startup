import { z } from 'zod';

/** GET /api/me response. */
export const meSchema = z.object({
  user: z.object({ email: z.email(), name: z.string() }).nullable(),
  /** False until Google keys are set, so the page hides a button that cannot work. */
  googleSignIn: z.boolean(),
});
export type Me = z.infer<typeof meSchema>;
