import type { AiLedger } from '@bms/ai';
import { LIMITS } from '@bms/core';
import { aiCalls, type Db } from '@bms/db';
import { eq, sql } from 'drizzle-orm';

/** Keeps the monthly and daily spending limits in the database. Both follow UTC. */
export function createAiLedger(db: Db, limits: { month?: number; day?: number } = {}): AiLedger {
  const { month = LIMITS.aiMonthlyBudgetMicros, day = LIMITS.aiDailyBudgetMicros } = limits;
  return {
    async reserve({ siteKey, attempt, model, maxCostMicros }) {
      const id = crypto.randomUUID();
      const now = new Date();
      const firstOfMonth = Date.UTC(now.getUTCFullYear(), now.getUTCMonth());
      const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
      const spentSince = (start: number) =>
        sql`(SELECT coalesce(sum(cost_micros), 0) FROM ai_calls WHERE created_at >= ${start})`;
      // Checking and saving in one statement stops calls at the same moment from passing the limit.
      // The row counts as a failed call at full price until `settle` replaces it.
      const { meta } = await db.run(sql`
        INSERT INTO ai_calls (id, site_key, attempt, result, model, input_tokens, output_tokens,
          cost_micros, duration_ms, created_at)
        SELECT ${id}, ${siteKey}, ${attempt}, 'error', ${model}, 0, 0, ${maxCostMicros}, 0,
          ${now.getTime()}
        WHERE ${spentSince(firstOfMonth)} + ${maxCostMicros} <= ${month}
          AND ${spentSince(midnight)} + ${maxCostMicros} <= ${day}`);
      return meta.changes === 1 ? id : null;
    },
    async settle(id, record) {
      await db.update(aiCalls).set(record).where(eq(aiCalls.id, id));
    },
  };
}
