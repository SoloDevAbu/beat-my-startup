# Putting the site online

Nothing here has run against a real Cloudflare account yet. The build, the settings check, the check of a
running site and the restore of a backup were tested on a local copy. Do staging first.

There are two sites: **staging** to try things (test payments, hidden from search engines) and
**production**, the real one. Each has its own address, database and keys. You need a domain that
Cloudflare manages, and about an hour.

## 1. Set up Cloudflare

1. Add your domain to a Cloudflare account and turn on the Workers Paid plan. The free plan allows very
   little computing time per visit, and keeps only 7 days of database history instead of 30.
2. In a terminal, in this repository, run the commands below. When Wrangler offers to add a database to
   your settings, answer **no**: the settings file already has a place for it.

   ```sh
   pnpm install
   cd apps/api
   pnpm exec wrangler login
   pnpm exec wrangler d1 create beat-my-startup-staging
   pnpm exec wrangler d1 create beat-my-startup
   pnpm exec wrangler r2 bucket create beat-my-startup-backups
   pnpm exec wrangler r2 bucket lifecycle add beat-my-startup-backups expire --expire-days 30
   ```

3. In `apps/api/wrangler.jsonc`, replace every `FILL-IN`: the two database ids that the commands
   printed, and the two addresses, such as `staging.example.com` and `example.com`. These are not secret.
   Merge the change with a pull request.

   Use addresses that nothing else uses. A deployment replaces an existing DNS record for the address
   without asking, and `Roll back` does not bring that record back.

4. Create a rate limiting rule for the domain under Security, WAF, as a second guard in front of the
   limits in the app. For example, 100 requests in 10 seconds from one address to `/api/`.

## 2. Create the keys

Run this in `apps/api` for each name, once with `--env staging` and once with `--env production`. It asks for
the value, so the key never lands in a file or in the history of your terminal. The first one asks
whether to create the Worker. Say yes.

```sh
pnpm exec wrangler secret put BETTER_AUTH_SECRET --env staging
```

<<<<<<< HEAD
| Name                                                    | Where it comes from                                                                         |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`                                    | `openssl rand -base64 32`                                                                   |
| `PLAY_SESSION_SECRET`                                   | `openssl rand -base64 32`, another one                                                      |
| `ANTHROPIC_API_KEY`                                     | Claude Console. Set a monthly spending limit there too                                      |
| `RESEND_API_KEY`, `EMAIL_FROM`                          | Resend, after you verified your domain there                                                |
| `DODO_PAYMENTS_API_KEY`, `DODO_PAYMENTS_WEBHOOK_SECRET` | Dodo Payments. Test mode for staging, live mode for production                              |
| `DODO_LAUNCH_PRODUCT_ID`, `DODO_PRO_PRODUCT_ID`         | The two products you create there, with the prices in `packages/core/src/plans.ts`          |
| `ADMIN_EMAILS`                                          | Your own sign-in address. It opens `/admin`, where you hide bosses and see removal requests |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`              | Google Cloud Console. Optional: without them there is no Google button                      |
=======
| Name                                                    | Where it comes from                                                                |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`                                    | `openssl rand -base64 32`                                                          |
| `PLAY_SESSION_SECRET`                                   | `openssl rand -base64 32`, another one                                             |
| `ADMIN_EMAILS`                                          | Your own email, or several with commas. These people can use `/admin`              |
| `ANTHROPIC_API_KEY`                                     | Claude Console. Set a monthly spending limit there too                             |
| `RESEND_API_KEY`, `EMAIL_FROM`                          | Resend, after you verified your domain there                                       |
| `DODO_PAYMENTS_API_KEY`, `DODO_PAYMENTS_WEBHOOK_SECRET` | Dodo Payments. Test mode for staging, live mode for production                     |
| `DODO_LAUNCH_PRODUCT_ID`, `DODO_PRO_PRODUCT_ID`         | The two products you create there, with the prices in `packages/core/src/plans.ts` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`              | Google Cloud Console. Optional: without them there is no Google button             |
>>>>>>> origin/main

`STATUS.md` has the exact addresses that Google and Dodo Payments ask for. Use different values for
staging and production, so that a mistake on staging cannot reach real customers.

## 3. Set up GitHub

In the repository settings, under Secrets and variables, Actions:

| Kind     | Name                    | Value                                                                                              |
| -------- | ----------------------- | -------------------------------------------------------------------------------------------------- |
| Secret   | `CLOUDFLARE_ACCOUNT_ID` | On the overview page of your Cloudflare account                                                    |
| Secret   | `CLOUDFLARE_API_TOKEN`  | A token for this account and domain only, that may edit Workers scripts, Workers routes, D1 and R2 |
| Variable | `VITE_CONTACT_EMAIL`    | The address that visitors can write to                                                             |
| Variable | `BACKUPS`               | `on`, once production runs                                                                         |

## 4. Before the first production deployment

The workflow refuses to deploy production until the first two are done.

- [ ] Fill in the parts marked "to fill in" in `apps/web/src/legal-pages.tsx`: your name and address, and
      your country.
- [ ] Have someone who knows the law read the privacy page and the terms, then remove the line "Draft of".
- [ ] On staging, make bosses from ten real websites. Read the jokes and compare the cost in the
      `ai_calls` table with the target of $0.01.
- [ ] On staging, buy Launch and Pro with a test card, then refund and cancel them.
- [ ] On staging, sign in with a real email address and with Google, and win a prize.
- [ ] Play on a real iPhone and a real Android phone. `docs/PLAN.md` lists what only they can show.
- [ ] Paste a game link into X, LinkedIn, WhatsApp and Slack, and look at the preview.
- [ ] Run the `Back up` workflow for staging and restore the copy, see `docs/BACKUP.md`.

## 5. Deploy

On GitHub: Actions, Deploy, Run workflow, on `main`. For production, also type `production`.

The workflow stops unless `CI passed` is green for that exact version. Then it builds the site, writes down
the version that runs now and the database bookmark, updates the database, adds the demo bosses, deploys
and checks the running site.

- **The run is red, but the site works:** the check after the deployment failed, and the workflow put the
  version before back by itself. The run shows this as "Go back to the version before". You need to do
  nothing more on Cloudflare. Fix the problem on `main` and deploy again.
- **The very first deployment** has no version to go back to. Its check waits longer, because Cloudflare
  first has to make a certificate for the new address.

## 6. Roll back

- **The new version is broken:** Actions, Roll back, Run workflow. It asks for a version id. The summary of
  each `Deploy` run shows the id of the version that ran before it. This takes about a minute and does not
  touch the database.
- **Data was damaged:** see `docs/BACKUP.md`.
- **One game is the problem:** hide it as an admin. That works at once and needs no deployment.

Afterwards, fix the problem on `main` with a normal pull request. The next deployment replaces the rollback.

To change a key while an older version runs, `wrangler secret put` refuses. Use this, then run `Deploy`:

```sh
pnpm exec wrangler versions secret put NAME --env production
```

## Changes to the database

A rollback brings back old code but not the old database, and for a moment during every deployment the
old code already uses the new database. So a migration may only add things. To rename or remove a column,
use two deployments: first ship code that no longer needs it, and remove it in a later one.

## Making the repository private

1. **Code scan.** GitHub gives its scanner (CodeQL) only to public repositories. When the repository is
   private, the `Code scan` job uses Semgrep instead, without any change by you. It is free, but finds
   less than CodeQL. Remove the "code scanning" rule from the ruleset for `main` _before_ you switch, or no
   pull request can be merged.
2. **Branch rules.** GitHub enforces rules on private repositories only on a paid plan. On the free plan,
   check `CI passed` yourself before each merge.
3. **Secret scan.** Ours (gitleaks, in CI) keeps working. GitHub's own one stops.
4. **Minutes.** Private repositories have a monthly limit of free GitHub Actions minutes, and each of the
   jobs in a CI run counts separately, rounded up. Look at the usage page after the first week.

GitHub changes its plans often. Look at its pricing page before you decide. Copies that others made while
the repository was public stay public.
