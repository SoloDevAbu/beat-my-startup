# Working in this repo

- Read `STATUS.md` first, then the relevant phase in `docs/PLAN.md`.
- Before a PR: `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, then a review by an agent
  that did not write the change.
- Never merge on red, skip a check or weaken a test. Update `STATUS.md` after each merge.
- The repo is public. Never commit keys, real emails or customer data.
- Prices are in `packages/core/src/plans.ts` and limits are in `packages/core/src/limits.ts`.
- `packages/game` must not contain website or API code.
- Record choices that are not obvious in `docs/DECISIONS.md`.
