# Status

Update this file after every merge. A new session must be able to continue from it alone.

**Now:** Phase 1 (Foundation), in progress.

## What works

- pnpm workspace with every package in place.
- Shared contracts in `packages/shared` with tests: boss config, game API, play sessions, plans,
  AI, payment and email interfaces, and basic API shapes.
- Plans and limits in `packages/core`.

## What does not exist yet

- There is no app to open yet. `apps/*`, `packages/game`, `packages/ai` and `packages/db` are empty.

## Next

1. Fakes, database tables and a basic running app.
2. Full CI: security scans, build and bundle size, Playwright.
3. Test PRs that prove broken changes are blocked.

## How to run it

Needs Node 22.19 or newer. No keys are needed.

    corepack enable
    pnpm install
    pnpm lint
    pnpm typecheck
    pnpm test

`pnpm format` fixes formatting.

## Known problems

None.

## Only the owner can do

Nothing yet.
