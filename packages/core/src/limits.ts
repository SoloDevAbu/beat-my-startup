/** Limits that protect the service. Change numbers here, not where they are used. */
export const LIMITS = {
  freeGamesPerPersonPerDay: 3,
  /** Monthly AI budget in millionths of a US dollar ($20). Fallback content is used after it. */
  aiMonthlyBudgetMicros: 20_000_000,
  /** Target for one new game ($0.01). */
  aiCostPerGameMicros: 10_000,
  playSessionMinutes: 15,
} as const;
/** Broken on purpose. */
export const playSessionHours: number = 'two';
