# Decisions

Newest last. Each entry says what was chosen and why.

1. **Biome instead of ESLint and Prettier.** We use TypeScript 7, and typescript-eslint only
   supports TypeScript below 6.1. Biome does not depend on TypeScript, and it is one fast tool.
2. **pnpm 10 and Node 22.** Both are supported and match the build machine. pnpm waits 24 hours
   before it accepts a new release (`minimumReleaseAge`), as a guard against malicious packages.
3. **Packages export TypeScript source.** Vite, Vitest and Wrangler all read it, so internal
   packages need no build step.
4. **Turborepo** runs tasks and skips packages whose inputs did not change, also between CI runs.
5. **The game measures and the server scores.** The game reports facts (time, damage, hits). The
   server calculates the score with `packages/core`, so a browser can never send a score.
6. **The page owns the start and end screens.** The game package has only the fight, the HUD and
   the sound. `start(seed)` both starts and restarts, so a restart needs no reload.
7. **Same config, seed and inputs give the same fight.** The simulated players need this, and it
   makes bugs repeatable.
8. **Look and behaviour are separate.** `prop` is what the boss throws, and `attacks` is how. A
   to-do app and an email app can share a pattern and still look different.
9. **Free accounts can save 3 games and Pro accounts 25.** The brief says "more games" without a
   number. Change it in `packages/core/src/plans.ts`.
10. **Launch covers one game, Pro covers the account.** A game has the features of its account's
    plan plus anything bought for that game.
11. **The first AI budget is $20 a month**, in `packages/core/src/limits.ts`. After that, new games
    use the pre-written content.
12. **Game types have their own entry, `@bms/shared/game`.** They mention `HTMLElement`, which does
    not exist in Cloudflare Workers, so the API must not load them.
13. **One Worker serves both the pages and the API.** They share an origin, so there is no CORS and
    cookies stay simple. In development, Vite serves the pages and passes `/api` to the Worker.
14. **Fake services must be asked for by name** (`SERVICES=fake`). A missing or wrong value is an
    error, so a bad deployment can never quietly run on fakes.
15. **Database tests use Miniflare directly.** Cloudflare's Vitest plugin does not support Vitest 5
    yet. Miniflare runs the same D1 engine.
16. **The fight is plain code without Phaser** (`packages/game/src/sim`). Phaser only draws it. Tests
    and simulated players can then run thousands of fights in seconds, and new art cannot change the
    balance. The same seed gives the same fight in one browser. Different browsers may round angles
    differently, so the server must not replay fights to check them.
17. **Danger, warnings and the player keep fixed colors.** Yellow means danger is coming, red hurts,
    green is you or a safe place. Brand colors go to the boss and the arena, so any palette is readable.
18. **Dashing through danger gives triple fire for a moment.** It makes the one extra button a skill to
    learn, and rewards playing close to danger.
19. **A boss that is being hit glows steadily instead of flashing.** Shots land ten times a second, and
    flashing that fast can trigger seizures.
20. **The site reader lives in `packages/ai`, not `apps/api`.** It has no server code: `fetch` and the
    DNS lookup are passed in, so it is tested without a network.
21. **Every name is looked up before it is opened, and again by `fetch`.** Workers cannot pin a
    connection to a checked address. A name that changes in between is stopped by Cloudflare, which
    refuses private addresses for deployed Workers. Local development does not have that last guard.
    IP addresses and unusual ports are refused outright. The API sets the
    `global_fetch_strictly_public` flag and must refuse our own domain, because Workers otherwise skip
    Cloudflare's protection when they call their own zone.
22. **CI installs gitleaks as a checked binary and uses `pnpm audit`.** This needs fewer third-party
    actions. High and critical dependency problems block a PR, lower ones do not.
23. **`CI passed` stands for every CI job.** It fails unless all of them succeeded, so jobs can be
    added or renamed without changing the repository settings. Code scan findings are the exception:
    that job only reports them, so a separate rule on `main` blocks high and critical ones.
24. **Login links open a page with a button.** Mail scanners open links, and a link that signs in
    directly would be used up before the person sees it. The token sits after `#`, so it stays out
    of server logs.
25. **A browser owns its drafts through a random cookie until its maker signs in.** The database
    keeps only a hash of it. At login the drafts move to the account, and then only the account
    opens them. A login link moves drafts only in the browser that asked for it. Otherwise a
    stranger could send their own link to a maker and take the maker's drafts.
26. **Every rate limit uses `useLimit`** in `apps/api/src/rate-limit.ts`, including those of Better
    Auth. It counts in one database statement. The keys are hashed because they hold IPs and emails.
27. **`packages/db` lists `kysely` although it does not use it.** Better Auth brings it in, and pnpm
    would otherwise install a second copy of Drizzle whose types do not match the first.
28. **Check `ON DELETE` in generated migrations.** drizzle-kit drops it when it adds a column with a
    foreign key, so migration 0001 was corrected by hand before it was merged.
29. **A plan limits published games, not drafts.** Drafts cost nothing to keep, and refusing to save
    one would lose a maker's work. Creating games has its own daily limit.
30. **A game that is not yours answers exactly like one that does not exist**, so nobody can find out
    which drafts exist.
31. **A maker cannot delete a game that an admin took down.** The record stops them from starting
    again with the same boss.
32. **The product name comes from the site, never from the AI.** Otherwise a site could talk the AI
    into showing another name. A rude or hateful name becomes "This startup".
33. **AI money is set aside before each call and corrected after it.** Many games made at once
    therefore cannot pass the monthly limit together. A call that ran out of time is counted at its
    highest price, because we cannot know what it cost.
34. **Sites about illness, grief, violence or money trouble get a gentle boss about paperwork,
    without AI.** A wrong joke there hurts people. This can change after tests with the real model.
35. **The text filter is only a first line.** It knows English and misses things, so games stay
    unlisted until their owner is verified, and people can report them.
36. **The server fills in the built web page for `/g/:slug`** instead of rendering React there. It adds
    the title, preview tags, a readable start and the game data, so the app needs no second request.
    `pnpm dev` serves that page without this step. Use `pnpm preview` to see it.
37. **We draw preview pictures ourselves, in pixels, as PNG files.** The usual libraries add megabytes to
    the Worker and need a font file. Ours are about 5 kB. The font has only Latin letters, so a name in
    another script is replaced on the picture, but not in the title and description next to it.
38. **A person's daily limit counts games, a network's limit counts tries.** A mistyped address
    should not cost a game. Clearing cookies gives new games, so the network limit is the real
    guard. It is higher because an office shares one address.
39. **Only AI bosses about pages we could read are saved for reuse**, for 30 days, in `site_bosses`.
    Otherwise a short outage of the AI or the site would decide what everyone gets. What a maker
    edits is never reused for others.
40. **With fake services, real websites are still opened.** Reading a site needs no key. Names ending
    in `.example` never exist, so those give made-up sites for tests.
41. **One day may use at most a fifth of the monthly AI money.** Limits per network can be passed by
    someone with many addresses. This keeps such a day from ending AI bosses for the month.
42. **Dodo and Resend are called with `fetch`, without their libraries.** We need four requests, and the
    Dodo library alone covers hundreds. Field names come from the types in `dodopayments` 2.68.
43. **A partial refund changes nothing, a full one ends the plan.** Money back as a favour should not
    take a boss away. A lost or unanswered dispute counts as a full refund.
44. **Paid access is worked out from saved payment events, never stored as a status.** Services repeat
    events and send them late. `payment_events` only grows, and `readEntitlements` in
    `packages/core` sorts by the time inside each event, so order and repeats cannot matter.
45. **Pro stays on for 3 extra days after an unpaid renewal**, because confirmations and card retries
    take time. A canceled Pro ends exactly on its last day and a refunded one at once.
46. **Live games stay live when Pro ends**, with our branding and without paid features. Breaking
    links that a maker already shared would punish their players.
47. **The payment service sends receipts and invoices**, not us. Dodo Payments is the legal seller.
48. **A visitor returns to `/thanks` after paying, and that page only waits.** The webhook is the one
    thing that gives access.
49. **The proof that a site is yours is not stored.** It is an HMAC of the account and the host, so it
    needs no table, and a tag that one maker added does not work for another account. The tag counts
    only in the page's head, on the same host, and without the query of the address.
50. **A proven site stays official.** We do not check again later. An admin can hide a game when a
    site changes hands.
51. **An embedded boss has its own address, `/embed/:slug`.** Only that page may be framed by other
    sites. The server sends the sandbox rules too, so a maker cannot drop them from the copied code. When
    Pro ends, the frame shows a link to the normal page instead of the game.
52. **Stats are counters per game and UTC day.** Reading them never touches the plays, so a popular
    game stays cheap. Only plausible results count.
53. **Sending a result twice returns the first receipt.** A page can safely try again when an answer
    gets lost, and a second, better result for the same session changes nothing.
54. **A play has two ids.** `playId` proves a win and goes only to the player. `shareId` is for score
    cards and links that anyone may see.
55. **Deleting an account removes everything except payment records and bosses that we took down.** Such
    a boss stays hidden, without its maker, its prize and its players' emails. Removal requests are
    deleted when an admin closes them. Someone whose Pro subscription can still renew must cancel
    first, because they could not sign in to cancel later.
56. **Admins are named in the `ADMIN_EMAILS` setting, not in the database.** No bug in the app can then
    make someone an admin. To everyone else the admin API looks like it does not exist.
57. **A removal request hides nothing by itself.** Anyone can send one, so an admin looks first and
    hides the game with one click. A restored game comes back as a draft, and a demo
    boss comes back published.
58. **A hidden boss blocks its page, not the whole website.** Nobody can publish another boss about the
    same page until they prove that the site is theirs. A block on the whole host would also stop
    unrelated products on hosts such as github.com. Bosses already published stay, and the admin's
    search lists them. A query on a home page changes nothing, but on a deeper page it may be
    another product, such as another video. Someone who uses that, or an encoded letter, can get past
    this, and an admin then hides that boss too.
59. **Difficulty is tuned for a player who improves.** "Wins within 3 to 6 tries" is measured with a
    simulated player that starts as a beginner and is average on the sixth try. A bot that is average
    from the start wins a normal boss in about 2 tries.
60. **Green shows only the next safe place in full.** With several walls or rings on the way, a full mark
    for a later one led players into the first one.
61. **Deployments start by hand, never from a merge.** Production also needs the word `production` typed in.
    A failed check puts the version before back by itself.
62. **The weekly database copy holds the tables first and the rows after them.** One normal export
    could not be restored, because rows came before the tables they point to.
63. **The ten demo bosses are products that do not exist.** We searched for each name. The demos are
    normal games in the database, so every page and test treats them like real ones.
64. **Every winner of a game gets the same code, and it is sent once per email address.** Shops
    limit how often a code works, and we cannot make codes for them. A winner keeps the code they won when
    the maker changes it.
65. **News from the maker is asked for after the prize is open, never with it.** Only the owner of the
    address can answer there, and the prize does not depend on the answer. Makers get only the emails of
    people who said yes, and otherwise only a number.
66. **Players manage their data with a link, without an account.** It holds a random id and works for
    one-click unsubscribe in mail apps. Addresses that nobody proves are deleted every night once their
    link is a day old.
67. **Points are counted after the fight, and playing never waits for them.** The page fetches the next
    session early. If the server cannot be reached, the fight works and simply has no points.
68. **One name appears once on a leaderboard, and anyone may use any name.** Names are not accounts. They
    pass the same word filter as boss text, which is only a first filter.
69. **The tests cannot prove clips in Safari.** Playwright's WebKit on Linux has no video recorder, so CI
    only shows that the page works without clips there.
70. **`SERVICES=real` starts only when every setting is there**, and the error names what is missing.
    Half a setup, such as real payments with fake emails, would take money and then fail people.
71. **All art is drawn by our own code** (`packages/game/src/art`), not loaded from picture files. Any
    brand colors work, the download stays small and nothing has a third-party license. Bosses are 72 by
    72 pixels, and one art pixel is 2 by 2 world units everywhere.
72. **Warnings are drawn into a layer of 180 by 320 pixels** that is scaled up with hard edges. They get the
    pixel look, and it costs less than drawing them at full size.
73. **The pixel font writes only letters that it has.** A boss with a Japanese name, for example, uses
    the system font instead of showing gaps.
74. **Marked shots follow the laser sweep.** Before, an average simulated player was almost never hit,
    because one side of the screen was always safe.
75. **All sound is made while playing, with the browser's own audio.** No sound files, no licenses and
    nothing to download. A boss always gets the same song, from its body, name and arena.
76. **A clip has the sound that the player hears.** Someone who muted the fight gets a silent clip.
77. **"No branding" also removes "Make a boss for your startup" after the fight.** That link is an
    advertisement for us, and makers pay to have none.
78. **The content rules for AI text also count for makers.** The server refuses to save a boss or a prize
    with an insult, politics or a link, and says which text it is. Without this, our site and our emails
    could carry any message. The filter knows only English and misses things, so an admin can still hide a boss.
    It also refuses some harmless text, such as a new line about hunger for a product named after a religion.
79. **A private repository is scanned by Semgrep instead of CodeQL**, because GitHub charges for CodeQL
    there. The job switches by itself.
80. **A failed query is logged without its values.** They can be emails or prize codes, and more people can
    read a log than the database.
81. **The site shares its colors with the fight.** Mint is the player, yellow is where the action is and
    coral is what hurts. Headings use Jersey 10, a pixel font, and all other text uses Atkinson
    Hyperlegible Next, which is made to be easy to read. Both are free to use and come from our own server.
82. **The demo on the home page is the real game page in a box.** It loads after a tap, so the home page
    stays small, and there is only one fight to maintain.
83. **Every night we delete expired sign-ins and drafts without an account that nobody changed for 30 days.**
    That is also how long the cookie lives that opens such a draft, unless its maker makes another boss.
84. **The leaderboard page ranks bosses, not players.** Points against an easy and a hard boss cannot be
    compared. Each boss shows its best player, and has its own list of players after a fight.
85. **The bosses of the week are chosen by play counts**, so nobody has to pick them. Only sponsors come
    first, and they are labelled.
86. **Every picture shows the address of its game, also without our branding.** A posted picture has no
    link, so without the address nobody could find the fight. It is not an advertisement.

## The merge game

87. **The owner asked for a second game, so there are two.** The brief said one excellent game. The
    boss fight stays as it is, and a game is either a fight or a merge game.
88. **The merge game is drawn on a plain canvas, without Phaser.** It has about 25 round things, so our own
    small physics are enough. It loads without the engine and can run on a server.
89. **A server can play a merge game again from its seed and its drops** (`replayMerge`). It uses only
    calculations that give the same result in every browser. A browser cannot just claim a win.
90. **Pictures are strokes in a JSON file for each kind of startup** (`packages/shared/src/merge-sets`),
    made in advance. AI never draws. A new kind of startup is one new file, and a page loads only its own.
91. **Every thing sits on a round token.** The part that touches is then exactly what players see, and
    each level has its own size, color and picture.
92. **Things turn upright again after they roll**, because a picture on its head is hard to read.
93. **The merge game ends after four minutes at the latest**, so that a replay stays cheap.
94. **A game is a boss or a merge game for good.** Both live in the same table, and `kind` in the saved
    JSON tells them apart. `gameWords` gives pages, previews and mails the words that fit each kind.
95. **A browser sends the drops of a merge game, never a score.** The server plays them again with the
    seed and the difficulty from the signed session. Results of older rules are refused, so
    `MERGE_RULES_VERSION` must go up with every change that moves a thing differently.
96. **The category decides the pictures before the website does.** Another site can send makers to
    `/?game=merge&url=example.com&category=Music`. It only fills in the form: a link that made a game by
    itself could use up a maker's games. The words we look for are in `packages/ai/src/merge/topics.ts`.
97. **Any win in the merge game beats any loss**, like in the boss fight: 10,000 points and 20 for every
    second left. A program that plays with the seed of its session can still win honestly by the rules.
    Stopping that needs more than a replay, so a prize should be worth less than such work.
98. **The name of a set is the slug of a Launch Nest category**, so a listing picks its pictures without
    guessing. `music` and `general` are ours. When Launch Nest adds a category, words decide until we
    draw a set for it. Related sets share some pictures, but never the whole story.
99. **The AI writes names and jokes for the pictures, and never draws.** It gets the names of our pictures
    and may only rename them. Without a category it also picks the set. Both tries together cost less than
    one cent, also with the longest website. When it fails, the words of the set are used.
100. **Saved merge games are in `site_bosses` too**, under `merge:<set>:<address>`, so this needed no new
     table. The set is in the key because one site can come with different categories.
101. **Every kind of startup has a demo puzzle** at `/g/demo-merge-<set>`, made by the same script as the
     demo bosses. The home page lets a visitor find theirs. Their ids start
     in a way that the random id of a maker's game never does. The weekly pages leave them out, to have room
     for makers.
102. **Pages about both games say "game", and pages of one game use its own words.** The boss stays on top of
     the home page, because it explains itself in one second.

## Security and speed before launch

103. **The game gets only the parts of Phaser that it uses** (`packages/game/phaser-parts.ts`). That halves
     the engine, from 428 to 220 kB compressed. On a slow phone connection the boss was ready after 3.7
     instead of 5.8 seconds. When a fight needs a new kind of Phaser object, add its file to the list
     there. The playground (`pnpm playground`) still has all of Phaser, so also try the built site.
104. **The Worker serves `/assets/`, not Cloudflare alone.** Built files never change, so browsers may keep
     them for a year. Cloudflare answers a missing file with the home page, and the same rule would make
     browsers keep that wrong answer for a year too. The Worker answers with 404 instead.
105. **A game's page names its engine for the browser** (`apps/api/src/preloads.ts`), so it loads next to
     the page's own code, not after it. Fonts are not preloaded: that made the first picture later.
106. **Preview pictures stay in Cloudflare's cache for a day**, under a hash of everything drawn on them. A
     changed boss gets a new picture at once, and nothing has to be deleted.
107. **Only the login routes that the site uses are open.** Better Auth brings about 25 more, such as
     changing a name to any length. A new kind of login must be added to `authRoutes`.
108. **One network can ask for 30 login emails an hour**, on top of the limits for each address and visitor.
     Otherwise one person could send our emails to hundreds of strangers.
