# Status

Update this file after every merge. A new session must be able to continue from it alone.

**Now:** Phase 1 (Foundation), in progress.

## What works

- The app runs locally with no keys: a home page, and `/g/demo`, which reads a demo boss from a local
  D1 database through the API and shows it as text. There is no fight yet.
- Shared contracts in `packages/shared`: boss config, game API, play sessions, plans, API shapes, and
  the AI, payment and email interfaces.
- Plans and limits in `packages/core`.
- Tables for games and AI calls in `packages/db`, with migrations tested on a local D1.
- Sign-in by email link, on `/login`. With fakes, the email is on `/api/dev/inbox` (local only).
  Google sign-in is built but only its redirect was tested, because it needs real keys.
- Fake AI (`packages/ai/src/fake.ts`), email and payments (`apps/api/src/fakes`). The API gets every
  service from `apps/api/src/services.ts`. No page uses them yet.

- CI (`.github/workflows/ci.yml`) runs 7 jobs in parallel: types and lint, unit and database tests,
  build and size, browser tests at phone and desktop size with an accessibility check, secret scan,
  dependency scan and code scan. `CI passed` is green only when all of them are.

## Next

1. Open test PRs that prove broken changes are blocked.
2. Phase 2 (the fight) and Phase 3 (URL to boss) can run in parallel.

## How to run it

Needs Node 22.19 or newer. No keys are needed.

    corepack enable
    pnpm install
    pnpm dev        # http://localhost:5173, reloads on change
    pnpm preview    # http://localhost:8787, the built app as one Worker

Checks: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm check-migrations`, `pnpm build` and
`pnpm e2e`. The last one needs `pnpm exec playwright install chromium` once. `pnpm format` fixes
formatting.

After a change in `packages/db/src/schema.ts`, run `pnpm --filter @bms/db generate --name <what_changed>`
and commit the migration. Never edit a migration that is already on `main`.

## Known problems

- Pages have no Content-Security-Policy or frame rules yet. Phase 8 (security review) needs one.
- Real AI, email and payment services are not built. `SERVICES` accepts only `fake`.

- The browser tests do not play a fight yet. Phase 2 must add that.
- The code scan (CodeQL) and GitHub's own secret scanning are free only while the repo is public.
  Before making it private, buy GitHub Advanced Security or replace the `code` job. The gitleaks
  secret scan keeps working.

## Only the owner can do

- Protect `main`: in Settings, Rules, Rulesets, choose New ruleset, Import a ruleset, and pick
  `.github/protect-main.json`. It requires a PR, a green `CI passed` on an up-to-date branch and no
  serious code scan findings. Until then GitHub does not stop a merge on red, so check it by hand.
- **Google sign-in:** create an OAuth client in Google Cloud Console. Its redirect address is
  `<APP_ORIGIN>/api/auth/callback/google`. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
- **Login itself:** set `APP_ORIGIN` and a random `BETTER_AUTH_SECRET` (`openssl rand -base64 32`).
