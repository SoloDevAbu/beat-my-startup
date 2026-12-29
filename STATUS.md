# Status

Update this file after every merge. A new session must be able to continue from it alone.

**Now:** the code of all eight phases in `docs/PLAN.md` is on `main`. Nothing is deployed. Everything was
tested with fake AI, payments and email only. Fresh agents reviewed the security of the whole app and
played the maker and player steps. The frame rate on a phone and the fun of the fight still need real people. The next steps need the owner: see the end of this file.

## What works

- The app runs locally with no keys: a home page, and `/g/demo`, which reads a demo boss from a local
  D1 database through the API.
- Shared contracts in `packages/shared`: boss config, game API, play sessions, plans, API shapes, and
  the AI, payment and email interfaces.
- Plans and limits in `packages/core`.
- Tables for games and AI calls in `packages/db`, with migrations tested on a local D1.
- Sign-in by email link, on `/login`. With fakes, the email is on `/api/dev/inbox` (local only).
  Google sign-in is built but only its redirect was tested, because it needs real keys.
- Makers edit, publish and delete their games on `/edit/:slug`, and see them on `/dashboard`. Tests
  prove that nobody else can.
- Makers can delete their account on the dashboard, with their bosses, stats and logins.
- The edit page shows plays, wins and shares of a boss. Pro adds the last 30 days, one row per day.
- Shared links: the server puts the title, preview tags and game data into `/g/:slug`
  (`apps/api/src/public-games.ts`). The preview picture is `/api/games/:slug/card.png`, drawn in
  `apps/api/src/card`. Unofficial games are labelled and noindex. No real social network has read it.
- Plans can be bought with the fake payment service: Pro on `/pricing`, and Launch on the edit page of
  a boss. Webhooks turn on what was paid for: no branding and more live games. The fake payment pages
  under `/api/dev/payments` (local only) can also renew, cancel, fail and refund.
- Makers with Pro can put a boss on their own site with the code on its edit page. It opens
  `/embed/:slug` in a sandboxed frame. A browser test proves that the frame cannot reach the page around it.
- Prizes: a maker with Launch or Pro and a proven site sets a prize on the edit page. A winner gets the
  code only after the server accepted the win and the link in an email was opened (`/prize`). Winners who
  say yes to news are in a CSV for the maker. `/my-data/:id` stops the news or deletes the data. A job
  in `apps/api/src/worker.ts` deletes unproven addresses every night.
  The claim form (`apps/web/src/claim-prize.tsx`) is on the end screen of a won fight. A browser test wins
  a whole fight with a simulated player (`packages/game/dev/autoplay.ts`) and opens the prize. Only the
  controls differ from the real game.
- A boss with `sponsored_until` in the future is marked as sponsored on its page and card. An admin
  starts or ends that week on `/admin`.
- Free bosses link to us before and after the fight. Launch and Pro take both links away.
- A maker proves that a site is theirs with a meta tag or a DNS TXT record, in the editor. Their games
  of that page then lose the "Unofficial" label. Tested with made-up sites, not with a real one.
- The site has its own look, a home page with a playable demo, `/privacy`, `/terms`, `robots.txt` and a
  sitemap. The legal texts are drafts with gaps for the owner to fill in. A lawyer has not read them.
- The editor shows the boss as it is now, and a maker can fight it before anyone else sees it
  (`apps/web/src/try-boss.tsx`). Test fights are never saved.
- A fresh agent went through all maker and player steps without help. Only winning needed the simulated
  player of the browser tests. A game was ready to play after 2.9 seconds on a simulated 4G phone.
- Ten made-up demo bosses can be played, such as `/g/demo` and `/g/noise-hydra`.
- The end screen saves the fight, shows the points and asks for a name for the leaderboard of that boss
  (`apps/api/src/scores.ts`). A shared `/g/:slug?play=<shareId>` link shows the score card of that fight
  and tells the friend which score to beat. Every picture has the address of its game.
  Without a connection the fight still works, but has no points.
- `/featured` lists the most fought bosses of the week and `/leaderboard` the hardest ones, both only with
  official games (`apps/api/src/weekly.ts`). Sponsored bosses are labelled on both, and
  come first only on `/featured`.
- After a fight, players can share the link and a clip of that fight (`apps/web/src/clip.ts`). Chrome and
  Safari should make MP4, Firefox makes WebM. Where recording or a share menu is missing, the page saves
  the clip, copies the link or leaves the button out. Turning the phone during a fight drops the clip.
- Fights can be saved: `POST /api/games/:slug/sessions` signs a session, `POST /api/plays` checks and
  scores the result, `POST /api/games/:slug/shares` counts a share. Makers see totals in the dashboard.
  Cheating is made harder, not impossible.
- Anyone can ask for a removal on `/remove`. Admins see the requests on `/admin`, and hide or restore
  games there.
- Fake AI (`packages/ai/src/fake.ts`), email and payments (`apps/api/src/fakes`). The API gets every
  service from `apps/api/src/services.ts`. No page uses them yet.
- The boss fight in `packages/game`: 12 attacks, 3 stages, touch, mouse and keyboard. It is drawn as
  pixel art by our own code in `packages/game/src/art`: 8 bosses, 6 arenas and 12 thrown things, in the
  maker's colors. There are no picture files.
  Music and effects are made while playing (`packages/game/src/sound`). Every body has its own song,
  which gets faster and fuller with each stage. The fight has a mute button and a switch for less motion.
  `/g/demo` plays it, with simple start and end screens. In that folder, `pnpm playground` opens it alone at
  http://localhost:5180 (`dev/main.ts` lists the options) and `pnpm balance` shows how simulated
  players do.
- The site reader in `packages/ai/src/site`: opens a public website safely and finds the product's
  name, words and brand colors. Tested with a fake network only.
- The boss maker in `packages/ai/src/boss`: turns those facts into a checked boss with AI, or with one of
  32 pre-written bosses when the AI fails or the month's money is used up. Tested with fake AI only.
- The form on the home page and `POST /api/games` (`apps/api/src/create-game.ts`) turn a website into a
  private draft and open it in the editor. With fakes, `taskly.example` and the other nine sample
  names have their own boss. Other addresses are really opened and get a pre-written boss.
  Three games per person per day, 30 tries per network. AI bosses are reused for 30 days.
- Ten saved sample sites in `packages/ai/fixtures/sites` become ten clearly different, valid bosses, with
  pre-written content and with hand-written answers in place of the AI. One of them tries to give
  the AI orders. Simulated players can beat all of them, and lose when they stand
  still.
- CI (`.github/workflows/ci.yml`) runs 8 jobs in parallel: types and lint, unit and database tests,
  build and size, browser tests at phone and desktop size with an accessibility check,
  shared links in Firefox and WebKit, secret scan,
  dependency scan and code scan. `CI passed` is green only when all of them are.
  A full run took 3 min 4 s. When GitHub is busy, jobs can wait several minutes to start.
- Proof that CI catches broken changes: PR 5 (type error), PR 6 (failing test) and PR 7 (fake secret)
  each failed in the expected job, which turned `CI passed` red. They are closed and were never merged.

- **A second game, the merge puzzle:** things fall into a box, two equal ones become the next better thing, and
  the seventh wins (`packages/game/src/merge`). It can be played alone: `pnpm playground` in
  `packages/game`, then http://localhost:5180/merge.html?set=music (`dev/merge.ts` lists the options).
  `pnpm merge-balance` shows how simulated players do: a new player first wins around try 3. There is a
  picture set for each of the 57 categories of Launch Nest, for music and for anything else. The AI picks
  one and writes names and jokes. Makers choose the game on the home page, edit it, publish and share it.
  The home page shows both games, with a demo puzzle for every category (`/g/demo-merge-<category>`).
  Prizes, clips and score cards work for it like for a boss, and browser tests win and lose one.

## Next

1. The owner looks at the screenshots and the local app, and says what to change.
2. The first deployment to staging, with `docs/DEPLOY.md`. The workflows for deploying, rolling back and
   weekly backups are written, but never ran against a real Cloudflare account. The check of a running
   site and the restore of a copy worked on a local one.
3. On staging, with real services: make bosses for ten real websites and read the jokes, buy, renew, cancel
   and refund in Dodo's test mode, win a prize and open its email, and sign in with Google.
4. A play test with about 5 people on real phones, and a shared link in real social networks.
5. Fill in the gaps in `/privacy` and `/terms`, and let a lawyer read them. Production refuses to deploy
   before that.
6. Decide if the repository becomes private. Read the warning in `docs/DEPLOY.md` first. Then deploy
   production.

## How to run it

Needs Node 22.19 or newer. No keys are needed.

    corepack enable
    pnpm install
    pnpm dev        # http://localhost:5173, reloads on change
    pnpm preview    # http://localhost:8787, the built app as one Worker

Checks: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm check-migrations`, `pnpm build` and
`pnpm e2e`. The last one needs `pnpm exec playwright install chromium` once. `pnpm e2e:browsers` tests
shared links in Firefox and WebKit, and needs `pnpm exec playwright install firefox webkit`. `pnpm format` fixes
formatting.

After a change in `packages/db/src/schema.ts`, run `pnpm --filter @bms/db generate --name <what_changed>`
and commit the migration. Never edit a migration that is already on `main`.

## Known problems

- Clips were never tested on a real phone. Check there that recording does not slow the fight down, and
  that the share menu offers the video.
- Real AI, Dodo Payments and Resend turn on with `SERVICES=real` and every value in `.env.example`. They
  were tested only against answers and message formats that we wrote ourselves, never against the real
  services. Before launch, try the AI on the ten sample sites and read the jokes, and buy, cancel and
  refund both plans in Dodo's test mode.
- The fight's balance is an estimate from simulated players (`pnpm balance` in `packages/game`). It
  assumes that new players improve over about six tries. Only a test with real people can confirm it.
- Nobody has listened to the music and effects yet. We only measured that they play, stay below the
  maximum volume, and go into clips. The frame rate was not measured on a real phone.
- The code scan (CodeQL) and GitHub's own secret scanning are free only while the repo is public.
  In a private one the code scan switches to Semgrep, and the gitleaks secret scan keeps working. See
  `docs/DEPLOY.md` before you switch.
- The editor asks before a link or a reload throws away unsaved changes, but not before the browser's
  Back button does.
- A winner who reloads the page before typing an email must win again to get the prize.
- Every request for a preview picture draws it again. With 20 visitors at once, one computer drew 91 a
  second (half of them within 0.22 s) and served 257 home pages a second, without errors. That was the
  local app, not Cloudflare. If a boss goes viral, store its picture in Cloudflare's cache.

## Only the owner can do

- Protect `main`: in Settings, Rules, Rulesets, choose New ruleset, Import a ruleset, and pick
  `.github/protect-main.json`. It requires a PR, a green `CI passed` on an up-to-date branch and no
  serious code scan findings. Until then GitHub does not stop a merge on red, so check it by hand.
- **Google sign-in:** create an OAuth client in Google Cloud Console. Its redirect address is
  `<APP_ORIGIN>/api/auth/callback/google`. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
- **Admins:** set `ADMIN_EMAILS` to the emails that may open `/admin`, separated by commas.
- **Fights:** set another random value as `PLAY_SESSION_SECRET`. It signs play sessions.
- **Login itself:** set `APP_ORIGIN` and a random `BETTER_AUTH_SECRET` (`openssl rand -base64 32`).
- **Payments:** in Dodo Payments, first in test mode, create a one-time product for Launch and a monthly
  one for Pro with the prices in `packages/core/src/plans.ts`. Add a webhook to
  `<APP_ORIGIN>/api/webhooks/payments` for payment, subscription, refund and dispute events. Then set the
  `DODO_` values in `.env.example`.
- **Play test:** ask about 5 people to play on their own phones, up to 6 tries each, without help. Note
  the try they first win on, what they say hit them unfairly, and if they want another go.
- **Emails:** verify your domain at Resend, then set `RESEND_API_KEY` and `EMAIL_FROM`.
- **Sponsor contact:** set `VITE_CONTACT_EMAIL` when building the site. Without it the pricing page says
  that Sponsor is not open yet.
