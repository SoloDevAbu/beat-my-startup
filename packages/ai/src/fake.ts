import type { AiProvider, AiRequest, AiResponse } from '@bms/shared';

/** What the fake answers next: some text, or an error to throw. */
export type FakeAnswer = string | Error;

/**
 * Stands in for the real AI in development and tests. It gives the answers in order and repeats
 * the last one. `requests` holds everything it was asked.
 */
export class FakeAiProvider implements AiProvider {
  readonly requests: AiRequest[] = [];
  readonly #answers: readonly [FakeAnswer, ...FakeAnswer[]];

  constructor(...answers: [FakeAnswer, ...FakeAnswer[]]) {
    this.#answers = answers;
  }

  async generate(request: AiRequest): Promise<AiResponse> {
    request.signal?.throwIfAborted();
    const answer = this.#answers[Math.min(this.requests.length, this.#answers.length - 1)];
    this.requests.push(request);
    if (answer === undefined || answer instanceof Error) throw answer;
    return {
      text: answer,
      model: request.model,
      stopReason: 'complete',
      // Roughly four characters per token.
      usage: {
        inputTokens: Math.ceil((request.system.length + request.user.length) / 4),
        outputTokens: Math.ceil(answer.length / 4),
      },
    };
  }
}
