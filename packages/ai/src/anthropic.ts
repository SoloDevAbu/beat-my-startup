import Anthropic, { APIError } from '@anthropic-ai/sdk';
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema';
import type { AiProvider, AiResponse } from '@bms/shared';
import { NotChargedError } from './boss/generate.ts';

interface AnthropicOptions {
  apiKey: string;
  /** Tests pass their own, so that no real call is ever made. */
  fetch?: typeof fetch;
}

/** Bad request, bad key, no access, unknown model, too large, too many requests, too busy. */
const TURNED_DOWN = new Set([400, 401, 403, 404, 413, 429, 529]);

/** Asks Claude. Costs money for every call, so only code that keeps the spending limit may use it. */
export function createAnthropicProvider({ apiKey, fetch }: AnthropicOptions): AiProvider {
  // The message leaves the key out, because errors end up in logs.
  if (!/^[\x21-\x7e]+$/.test(apiKey)) throw new Error('ANTHROPIC_API_KEY is missing or damaged');
  const client = new Anthropic({
    apiKey,
    // The caller retries, because it also has to set money aside for each try.
    maxRetries: 0,
    ...(fetch && { fetch }),
  });

  return {
    async generate({ model, system, user, jsonSchema, maxOutputTokens, signal }) {
      const { type, schema } = jsonSchemaOutputFormat({ ...jsonSchema, type: 'object' });
      const call = client.messages.create(
        {
          model,
          max_tokens: maxOutputTokens,
          system,
          messages: [{ role: 'user', content: user }],
          // Thinking is on by default and is paid as output. A short joke needs little of it.
          output_config: { effort: 'low', format: { type, schema } },
        },
        { ...(signal && { signal }) },
      );
      const message = await call.catch((error: unknown) => {
        // Only when it was clearly turned down before the model started. For the others, such as a
        // timeout (408, 504) or a lost connection, we can't know.
        if (error instanceof APIError && TURNED_DOWN.has(error.status ?? 0)) {
          throw new NotChargedError(`The AI service answered ${error.status}`, { cause: error });
        }
        throw error;
      });
      const { usage } = message;
      return {
        text: message.content.map((block) => (block.type === 'text' ? block.text : '')).join(''),
        model: message.model,
        stopReason: toStopReason(message.stop_reason),
        usage: {
          inputTokens:
            usage.input_tokens +
            (usage.cache_creation_input_tokens ?? 0) +
            (usage.cache_read_input_tokens ?? 0),
          outputTokens: usage.output_tokens,
        },
      };
    },
  };
}

function toStopReason(reason: Anthropic.StopReason | null): AiResponse['stopReason'] {
  if (reason === 'end_turn') return 'complete';
  // Anything else gives an answer we can't use, such as one that does not fit the schema.
  return reason === 'refusal' ? 'refused' : 'max-tokens';
}
