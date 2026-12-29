interface Price {
  /** Micro-dollars per token, which is the same number as dollars per million tokens. */
  input: number;
  output: number;
}

/** Checked on 2026-12-29: https://platform.claude.com/docs/en/about-claude/pricing */
const PRICES: Record<string, { normal: Price; longPrompt?: Price & { above: number } }> = {
  'claude-haiku-5-5': {
    normal: { input: 0.1, output: 0.5 },
    longPrompt: { above: 100_000, input: 0.5, output: 2.5 },
  },
};

/** Millionths of a US dollar, rounded up. Throws for a model without a known price. */
export function costMicros(
  model: string,
  { inputTokens, outputTokens }: { inputTokens: number; outputTokens: number },
): number {
  const prices = PRICES[model];
  if (!prices) throw new Error(`Add the price of ${model} to packages/ai/src/cost.ts first`);
  const { longPrompt, normal } = prices;
  const price = longPrompt && inputTokens > longPrompt.above ? longPrompt : normal;
  return Math.ceil(inputTokens * price.input + outputTokens * price.output);
}
