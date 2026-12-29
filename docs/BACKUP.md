# Database backups

There are two, because they protect against different things.

|              | Time Travel                                         | Weekly copy                                                         |
| ------------ | --------------------------------------------------- | ------------------------------------------------------------------- |
| What         | Cloudflare keeps every change by itself             | `Back up` workflow, to the private bucket `beat-my-startup-backups` |
| Goes back to | Any minute of the last 30 days (7 on the free plan) | Sunday night, last 30 days                                          |
| Use it for   | A bad migration, a wrong delete                     | A deleted database, or moving to another account                    |

Files in the bucket hold email addresses. Keep the bucket private, never attach a copy to an issue or a
workflow, and delete copies on your computer when you are done. The bucket deletes them after 30
days, so that data people asked us to delete does not live on in a backup.

## Go back in time

This replaces the whole database, and loses what happened after the chosen moment, including payments and
winners. Every `Deploy` run shows the bookmark from just before it.

```sh
cd apps/api
pnpm exec wrangler d1 time-travel info DB --env production --timestamp 2027-01-15T09:30:00Z
pnpm exec wrangler d1 time-travel restore DB --env production --bookmark <bookmark>
```

The second command prints the bookmark of the moment before it. Keep it: restoring that one undoes the
restore. If the code is newer than the restored database, run `Deploy` or `Roll back` after it.

Afterwards, in Dodo Payments, send the webhooks of the lost time again. Repeated events are harmless.

## Restore a weekly copy

It goes into a new, empty database, so the broken one stays as it is. When Wrangler offers to add the new
database to your settings, answer **no**.

```sh
cd apps/api
pnpm exec wrangler r2 object get beat-my-startup-backups/<file>.sql.gz --file backup.sql.gz --remote
gunzip backup.sql.gz
pnpm exec wrangler d1 create beat-my-startup-restored
pnpm exec wrangler d1 execute beat-my-startup-restored --remote --file backup.sql
pnpm exec wrangler d1 execute beat-my-startup-restored --remote --command "SELECT count(*) FROM games"
rm backup.sql
```

Then put the id and name of the new database in `apps/api/wrangler.jsonc` and deploy.

While a copy is being made, the database does not answer. For a small database that takes seconds. The
workflow runs on Monday at 3:00 in India, a quiet time.

## Check that it still runs

GitHub turns off timed workflows in a public repository after 60 days without activity, and the bucket
deletes copies after 30 days. So a quiet project can end up with no copy at all. Once a month, look at
Actions, Back up. If it is turned off, turn it on again and run it once by hand.

## Test it

A backup that nobody restored is only a hope. Every three months, restore the newest copy into a new
database, compare the number of games with the real one, and delete the test database.

Tested so far, on 29 December 2026: a copy of a local database, made in the same way, was restored into an
empty one, and the tables and rows matched. The real commands with `--remote` were not tested.
