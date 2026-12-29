import type { AiCallRecord, AiProvider, AiRequest, AiResponse } from '@bms/shared';
import { costMicros } from './cost.ts';

export const AI_MODEL = 'claude-haiku-5-5';

/** Below this, a second try would not finish in time. */
const MIN_RETRY_MS = 3_000;

/** Keeps the monthly spending limit. */
export interface AiLedger {
  /**
   * Sets aside the most that a call can cost. Must be one atomic step, so that many games made at
   * once cannot pass the limit together. Returns null when the money for this month is used up.
   */
  reserve(call: ReservedCall): Promise<string | null>;
  /** Replaces the reserved amount with the real one. Without this the full amount stays counted. */
  settle(id: string, record: AiCallRecord): Promise<void>;
}

/** Providers throw this when the service turned a call down, so that it cost nothing. */
export class NotChargedError extends Error {
  override name = 'NotChargedError';
}

export interface ReservedCall {
  siteKey: string;
  attempt: AiCallRecord['attempt'];
  model: string;
  maxCostMicros: number;
}

export interface AskOptions {
  ai: AiProvider;
  ledger: AiLedger;
  model?: string;
  /** For both tries together. */
  timeoutMs?: number;
}

export type Parsed<T> =
  | { ok: true; draft: T }
  /** `problems` never repeats the answer's text, so it is safe to put in a new prompt. */
  | { ok: false; problems: string[] };

export interface AiTask<T> {
  siteKey: string;
  system: string;
  /** Gets what was wrong with the answer before, which is nothing at first. */
  user(problems: string[]): string;
  jsonSchema: Record<string, unknown>;
  /** Long enough for every good answer. It is paid for only when used, but reserved in full. */
  maxOutputTokens: number;
  parse(answer: string): Parsed<T>;
}

/** Asks the AI, and tries once more if the answer is bad. Null means: use pre-written content. */
export async function askAi<T>(
  { siteKey, system, user, jsonSchema, maxOutputTokens, parse }: AiTask<T>,
  { ai, ledger, model = AI_MODEL, timeoutMs = 12_000 }: AskOptions,
): Promise<T | null> {
  const deadline = Date.now() + timeoutMs;
  const signal = AbortSignal.timeout(timeoutMs);
  let problems: string[] = [];

  for (const attempt of [1, 2] as const) {
    if (attempt === 2 && deadline - Date.now() < MIN_RETRY_MS) break;
    const request: AiRequest = {
      model,
      system,
      user: user(problems),
      jsonSchema,
      maxOutputTokens,
      signal,
    };
    const maxCostMicros = highestCost(request);
    const id = await ledger
      .reserve({ siteKey, attempt, model, maxCostMicros })
      .catch((error: unknown) => {
        // Without a record we can't keep the spending limit, so don't spend.
        console.error('Could not reserve AI money', error);
        return null;
      });
    if (id === null) break;

    const { record, draft, ...outcome } = await callAi(ai, request, {
      attempt,
      maxCostMicros,
      parse,
    });
    await ledger.settle(id, record).catch((error: unknown) => {
      // The reserved amount stays counted, so the limit still holds.
      console.error('Could not record an AI call', error);
    });
    if (draft) return draft;
    // The same question would be refused again.
    if (record.result === 'refused') break;
    problems = outcome.problems;
  }
  return null;
}

async function callAi<T>(
  ai: AiProvider,
  request: AiRequest,
  {
    attempt,
    maxCostMicros,
    parse,
  }: Pick<ReservedCall, 'attempt' | 'maxCostMicros'> & Pick<AiTask<T>, 'parse'>,
): Promise<{ record: AiCallRecord; draft?: T; problems: string[] }> {
  const start = Date.now();
  const base = { attempt, model: request.model };
  let response: AiResponse;
  try {
    // Reserving the money may have used up the time.
    if (request.signal?.aborted) return unanswered(0);
    response = await Promise.race([ai.generate(request), stopped(request)]);
  } catch (error) {
    console.error('AI call failed', error);
    // We may still pay for a call that we lost, but can't know how much.
    return unanswered(error instanceof NotChargedError ? 0 : maxCostMicros);
  }

  const { text, stopReason, usage } = response;
  const parsed = stopReason === 'complete' ? parse(text) : null;
  const result =
    stopReason === 'refused' ? 'refused' : parsed?.ok ? 'ok' : ('invalid-output' as const);
  const record: AiCallRecord = {
    ...base,
    result,
    ...usage,
    costMicros: costMicros(request.model, usage),
    durationMs: Date.now() - start,
  };
  if (parsed?.ok) return { record, draft: parsed.draft, problems: [] };
  return { record, problems: parsed?.problems ?? ['The answer was too long'] };

  function unanswered(cost: number) {
    const record: AiCallRecord = {
      ...base,
      result: 'error',
      inputTokens: 0,
      outputTokens: 0,
      costMicros: cost,
      durationMs: Date.now() - start,
    };
    return { record, problems: [] };
  }
}

/** Rejects when time is up, also when the AI service ignores the signal. */
function stopped({ signal }: AiRequest): Promise<never> {
  return new Promise((_, reject) => {
    signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
}

/** A token is never shorter than one byte, so bytes give a safe upper limit. */
function highestCost({ model, system, user, jsonSchema, maxOutputTokens }: AiRequest): number {
  const bytes = new TextEncoder().encode(system + user + JSON.stringify(jsonSchema)).length;
  // The service adds a few hundred tokens of its own to explain the schema.
  return costMicros(model, { inputTokens: bytes + 1_000, outputTokens: maxOutputTokens });
}
