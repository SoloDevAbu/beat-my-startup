/** Limits that protect the service. Change numbers here, not where they are used. */
export const LIMITS = {
  freeGamesPerPersonPerDay: 3,
  /** Monthly AI budget in millionths of a US dollar ($20). Fallback content is used after it. */
  aiMonthlyBudgetMicros: 20_000_000,
  /** Target for one new game ($0.01). */
  aiCostPerGameMicros: 10_000,
  playSessionMinutes: 15,
  loginLinkMinutes: 15,
  /** Login requests from one visitor, for any address. */
  loginTriesPerVisitor: { max: 10, windowSeconds: 60 },
  /** Links to one address, asked for by one visitor. */
  loginEmailsPerVisitor: { max: 3, windowSeconds: 3_600 },
  /** Links to one address, whoever asks. Higher, because a stranger can use these up. */
  loginEmailsPerAddress: { max: 20, windowSeconds: 3_600 },
  /** A win can be turned into a prize for this long, and so can the link in the email. */
  prizeClaimHours: 24,
  /** Prize emails asked for by one visitor, for any address. */
  prizeClaimsPerVisitor: { max: 10, windowSeconds: 3_600 },
  /** Prize emails to one address, whoever asks. */
  prizeEmailsPerAddress: { max: 5, windowSeconds: 3_600 },
  checkoutsPerAccount: { max: 20, windowSeconds: 3_600 },
  /** Pro stays on this long after an unpaid renewal, because confirmations and retries take time. */
  proGraceDays: 3,
} as const;
