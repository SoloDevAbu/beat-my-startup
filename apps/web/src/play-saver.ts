import type { PlayReceipt, PlaySession, PublicGame } from '@bms/shared';
import { ApiRequestError, createSession, submitPlay } from './api.ts';
import type { PlayResult } from './play-game.ts';

/** Sessions last an hour on the server. An older one could run out during the fight. */
const MAX_AGE_MS = 50 * 60_000;
const RETRY_AFTER_MS = [1_000, 3_000];

const isConflict = (error: unknown) =>
  error instanceof ApiRequestError && error.code === 'conflict';

/**
 * Gets a signed session before each fight and sends the result after it. The next session is fetched
 * early, so that a restart never waits. Without a session the fight still works, but has no score.
 */
export class PlaySaver {
  /** True when the game or its rules changed, so the page has to load again. */
  outdated = false;
  private next: { session: PlaySession; at: number } | null = null;
  private current: PlaySession | null = null;
  private readonly game: Pick<PublicGame, 'slug' | 'revision'> | null;

  /** Null for a fight that must not be saved. */
  constructor(game: Pick<PublicGame, 'slug' | 'revision'> | null) {
    this.game = game;
  }

  /** Never fails. */
  async prepare(): Promise<void> {
    if (!this.game) return;
    try {
      const session = await createSession(this.game.slug, this.game.revision);
      this.next = { session, at: Date.now() };
    } catch (error) {
      if (isConflict(error)) this.outdated = true;
    }
  }

  /** Gets a session when there is none, for example because the network was gone, or it is old. */
  refresh(): void {
    if (!this.isFresh()) void this.prepare();
  }

  private isFresh(): boolean {
    return this.next !== null && Date.now() - this.next.at < MAX_AGE_MS;
  }

  /** The seed for the fight that starts now. */
  begin(): number {
    this.current = this.isFresh() ? (this.next?.session ?? null) : null;
    this.next = null;
    void this.prepare();
    return this.current?.seed ?? crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
  }

  /** Null when the result could not be saved. */
  async finish(result: PlayResult): Promise<PlayReceipt | null> {
    const session = this.current;
    this.current = null;
    this.refresh();
    if (!session) return null;
    for (const wait of [...RETRY_AFTER_MS, null]) {
      try {
        return await submitPlay({ token: session.token, ...result });
      } catch (error) {
        // This page is older than the rules on the server.
        if (isConflict(error)) this.outdated = true;
        // The server understood and refused, so asking again gives the same answer.
        if (error instanceof ApiRequestError && error.code !== 'internal') return null;
        if (wait === null) return null;
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
    }
    return null;
  }
}
