/** Limits that protect the service. Change numbers here, not where they are used. */
export const LIMITS = {
  freeGamesPerPersonPerDay: 3,
  /** Tries from one network, also failed ones. Higher, because offices share one address. */
  newGamesPerNetwork: { max: 30, windowSeconds: 86_400 },
  /** After this a site is read again, because products change. */
  savedBossDays: 30,
  /** Monthly AI budget in millionths of a US dollar ($20). Fallback content is used after it. */
  aiMonthlyBudgetMicros: 20_000_000,
  /** One day may use a fifth of it, so that a busy or hostile day does not end the month. */
  aiDailyBudgetMicros: 4_000_000,
  /** Target for one new game ($0.01). */
  aiCostPerGameMicros: 10_000,
  /** Long, because a player may pause, and the page fetches the next session early. */
  playSessionMinutes: 60,
  loginLinkMinutes: 15,
  /** "Is this my site?" checks by one account. Each one opens a website. */
  domainChecksPerAccount: { max: 20, windowSeconds: 3_600 },
  /** Fights that one visitor can start. People behind one office address share this. */
  playsPerVisitor: { max: 60, windowSeconds: 60 },
  /** A result is sent again when the first answer got lost. */
  replaysPerSession: { max: 3, windowSeconds: 3_600 },
  /** Puzzles that the server plays again for one network. A hostile one can take a quarter second. */
  replaysPerVisitor: { max: 30, windowSeconds: 60 },
  /** Names entered for the leaderboard. */
  namesPerVisitor: { max: 30, windowSeconds: 3_600 },
  leaderboardSize: 10,
  /** Bosses on the weekly pages. */
  weeklyBosses: 12,
  /** Fewer fights in a week say nothing about how hard a boss is. */
  rankedBossPlays: 5,
  /** Shares of one game by one visitor that count in the stats. */
  sharesPerVisitor: { max: 5, windowSeconds: 86_400 },
  /** "Remove my site" requests. */
  removalRequestsPerVisitor: { max: 5, windowSeconds: 86_400 },
  /** Login requests from one visitor, for any address. */
  loginTriesPerVisitor: { max: 10, windowSeconds: 60 },
  /** Links to one address, asked for by one visitor. */
  loginEmailsPerVisitor: { max: 3, windowSeconds: 3_600 },
  /** Links to any address, asked for by one visitor. An office shares this. */
  loginEmailsPerNetwork: { max: 30, windowSeconds: 3_600 },
  /** Links to one address, whoever asks. Higher, because a stranger can use these up. */
  loginEmailsPerAddress: { max: 20, windowSeconds: 3_600 },
  /** A win can be turned into a prize for this long, and so can the link in the email. */
  prizeClaimHours: 24,
  /** Prize emails asked for by one visitor, for any address. */
  prizeClaimsPerVisitor: { max: 10, windowSeconds: 3_600 },
  /** Prize emails for one win, so that a win cannot be used to write to many strangers. */
  prizeEmailsPerWin: { max: 3, windowSeconds: 86_400 },
  /** Prize emails to one address, whoever asks. */
  prizeEmailsPerAddress: { max: 5, windowSeconds: 3_600 },
  checkoutsPerAccount: { max: 20, windowSeconds: 3_600 },
  /** Pro stays on this long after an unpaid renewal, because confirmations and retries take time. */
  proGraceDays: 3,
} as const;
