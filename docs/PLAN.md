# Plan

Paid Claude credits end on 30 December 2026, so the most valuable work comes first: the shared
base, then a fun fight, then turning a URL into a boss.

## Rules for parallel work

- Contracts live in `packages/shared`. Change them in their own small PR, and tell the other owners.
- One owner per area. Owners do not edit another area without agreement.
- Only one open PR at a time may add a database migration.
- Every PR has one purpose, is reviewed by someone who did not write it, and has green CI.

| Area               | Folders                                              | Can start after  |
| ------------------ | ---------------------------------------------------- | ---------------- |
| Foundation         | root files, `.github`, first version of each package | now              |
| Fight              | `packages/game`                                      | shared contracts |
| URL to boss        | `packages/ai`, site reader in `apps/api`             | shared contracts |
| Pages and sharing  | `apps/web`, public pages in `apps/api`               | Foundation       |
| Accounts and money | `packages/core`, `packages/db`, account API          | Foundation       |

## Phases

### 1. Foundation

Repo, CI, shared types, fakes and a basic running app.
**Done when:** the app runs locally with no keys, and test PRs with a type error, a failing test
and a fake secret are blocked.

### 2. Fun core

The full fight with plain shapes, 3 stages, all 12 attack patterns and simulated players.
**Done when:** a fresh reviewer finds the fight fair, clear and well paced from recordings and
simulation results. Simulated new players, who improve with each try,
win within about 3 to 6 tries (an estimate), and a
restart takes under 1 second.

### 3. URL to boss

Safe website reading, AI JSON, fallback content, cost records and the monthly limit.
**Done when:** 10 saved sample sites create clearly different, playable bosses, and tests show that
private addresses, bad redirects and instructions hidden in a site are all handled.

### 4. Art and sound

8 bodies, 12 attacks, 6 arenas, effects and chiptune music, all original.
**Done when:** the 10 bosses look different side by side, the download is 1.5 MB or less
compressed, and the measured frame rate meets the limit on an emulated phone.

### 5. Sharing

Public pages, preview images, score cards, clips and leaderboards.
**Done when:** a shared link shows the right preview, and clips work or fail gracefully in Chromium,
Firefox and WebKit.

### 6. Accounts and dashboard

Login, editing, domain verification, stats, removal requests and admin.
**Done when:** tests prove that makers cannot read each other's games, stats or emails.

### 7. Making money

Plans, payments, prize codes, email collection, CSV export and embed.
**Done when:** every plan works from start to finish with the fake payment service, repeated
webhooks change nothing, and a prize code never reaches a browser early.

### 8. Launch ready

Landing page, SEO, legal drafts, security review, load test, 10 fictional demo bosses and the
deployment, rollback and backup guides.
**Done when:** a fresh agent completes the maker and player flows without help.

## Risks

| Risk                                             | What we do                                                                             |
| ------------------------------------------------ | -------------------------------------------------------------------------------------- |
| Credits end before the work does                 | Work in order of value, keep `main` green, keep `STATUS.md` current                    |
| The fight is not fun                             | Plain shapes and simulated players first. A human play test is still needed            |
| Phaser is too large for a 3-second start         | Load the page first and the game after it, and check size in CI                        |
| The site reader is used to reach private systems | Allow public addresses only, check every redirect, limit time and size                 |
| A website tries to instruct the AI               | The AI can only fill a strict schema, and every answer is validated                    |
| Cheating                                         | Signed sessions and plausibility checks. We reduce cheating and don't claim to stop it |
| Attacks on people through boss text              | Fixed tone rules, length limits, a report link and instant hiding by an admin          |
| Real services behave differently from fakes      | Test with real keys before launch. Listed as an owner task                             |

## Needs a real phone

Frame rate, touch feel, sound start on iOS, and load time on a real mobile network.
