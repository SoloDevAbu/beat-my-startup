import type { AiRequest } from '@bms/shared';
import { describe, expect, it, vi } from 'vitest';
import { createAnthropicProvider } from './anthropic.ts';
import { AI_MODEL } from './ask.ts';
import { generateDraft } from './boss/generate.ts';
import { DRAFT_JSON_SCHEMA } from './boss/prompt.ts';
import { SAMPLE_ANSWERS } from './samples.ts';
import { MemoryLedger, sampleFacts } from './testing.ts';

const request: AiRequest = {
  model: AI_MODEL,
  system: 'rules',
  user: 'website',
  jsonSchema: DRAFT_JSON_SCHEMA,
  maxOutputTokens: 4_000,
};

/** An answer in the format of the Messages API. */
const reply = (text: string, change = {}) => ({
  id: 'msg_1',
  type: 'message',
  role: 'assistant',
  model: AI_MODEL,
  content: [
    { type: 'thinking', thinking: '', signature: 'x' },
    { type: 'text', text },
  ],
  stop_reason: 'end_turn',
  stop_sequence: null,
  usage: {
    input_tokens: 100,
    output_tokens: 50,
    cache_creation_input_tokens: 20,
    cache_read_input_tokens: 3,
  },
  ...change,
});

function setup(answer: () => Response | Promise<Response>) {
  const fetcher = vi.fn(async (_url: unknown, _init?: RequestInit) => answer());
  const ai = createAnthropicProvider({ apiKey: 'test', fetch: fetcher as typeof fetch });
  return { ai, fetcher };
}

describe('createAnthropicProvider', () => {
  it('sends the request in the way Claude Haiku 5.5 expects', async () => {
    const { ai, fetcher } = setup(() => Response.json(reply('{}')));
    await ai.generate(request);
    const body = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body));
    expect(body).toMatchObject({
      model: 'claude-haiku-5-5',
      max_tokens: 4_000,
      system: 'rules',
      messages: [{ role: 'user', content: 'website' }],
      output_config: { effort: 'low', format: { type: 'json_schema' } },
    });
    // The service refuses schemas with these.
    const schema = JSON.stringify(body.output_config.format.schema);
    expect(schema).not.toMatch(/"(maxLength|minLength|pattern|maxItems|\$schema)":/);
    expect(schema).toContain('"additionalProperties":false');
  });

  it('returns only the text, and counts every kind of input token', async () => {
    const { ai } = setup(() => Response.json(reply('{"a":1}')));
    expect(await ai.generate(request)).toEqual({
      text: '{"a":1}',
      model: AI_MODEL,
      stopReason: 'complete',
      usage: { inputTokens: 123, outputTokens: 50 },
    });
  });

  it.each([
    ['refusal', 'refused'],
    ['max_tokens', 'max-tokens'],
    ['schema_enforcement_failed', 'max-tokens'],
  ])('reads the stop reason %s', async (stop_reason, expected) => {
    const { ai } = setup(() => Response.json(reply('', { stop_reason })));
    expect((await ai.generate(request)).stopReason).toBe(expected);
  });

  it('makes a boss together with the rest', async () => {
    const answer = SAMPLE_ANSWERS['taskly.example'];
    const { ai } = setup(() => Response.json(reply(JSON.stringify(answer))));
    const ledger = new MemoryLedger(1_000_000);
    expect(await generateDraft(sampleFacts, { ai, ledger })).toEqual({
      // The name comes from the page, not from the AI.
      draft: { ...answer, productName: sampleFacts.productName },
      source: 'ai',
    });
  });

  it.each([
    ['costs nothing when the service is too busy', () => new Response('{}', { status: 529 }), true],
    [
      'keeps the reserved cost after a server error',
      () => new Response('', { status: 500 }),
      false,
    ],
    ['keeps the reserved cost after a timeout', () => new Response('', { status: 504 }), false],
    ['keeps the reserved cost when the line drops', () => Promise.reject(new Error('x')), false],
  ])('%s, and does not retry by itself', async (_name, answer, isFree) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { ai, fetcher } = setup(answer);
    const ledger = new MemoryLedger(1_000_000);
    expect((await generateDraft(sampleFacts, { ai, ledger })).source).toBe('fallback');
    // The two tries of `generateDraft`.
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(ledger.reserved).toHaveLength(2);
    expect(ledger.spent === 0).toBe(isFree);
    vi.restoreAllMocks();
  });

  it.each(['', ' ', 'sk-a…b', 'sk-a\nb'])(
    'refuses the damaged key "%s" without showing it',
    (apiKey) => {
      expect(() => createAnthropicProvider({ apiKey })).toThrow(/^ANTHROPIC_API_KEY is missing/);
    },
  );
});
