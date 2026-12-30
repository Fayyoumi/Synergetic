# Sahra (سهرة)

Arabic-first party games for Arab gatherings, hosted by Kassa the tea glass.
Next.js 16 + Supabase. Read `../CLAUDE.md` for conventions and `docs/SAHRA_SPEC.md` for the full spec.

> Status: the spec's eight MVP milestones are built, plus everything in its Phase 2 list except real payments and native apps. What's left needs the owner: deploying to production (below), approving the drafted content (open `/admin`: the "جاهزين للتجربة؟" checklist at the top shows, per game, how much is approved and what's missing), and choosing a payment provider. Since the MVP: Mafia, weekly leagues, "Do you know me?", streak freezes, "True or made up?", "Name them all", more badges, "Who wrote it?", the country cup, the map quiz, English content, picture questions, groups (invites, the next gathering, who's coming, a calendar file, a printable invite card, secret prompts before the night, memories, a leaderboard), the host guide, feedback after the night, the phone remote, pilot CSV exports, levels, accounts, stickers, the shop and trivia stats.

## What's in it

| Where | What |
| --- | --- |
| `/` | Home. `/en` is the English version of every page. |
| `/play/solo` | Solo trivia: classic (5 questions), daily challenge, sudden death |
| `/play/group` | Create a room on the TV: team trivia, charades, "Who among us?", "Do you know me?", "True or made up?", Mafia |
| `/join` and `/join/<code>` | Phones join by QR code or 4-digit code: no app, no account |
| `/leagues` | The weekly league: your tier, this week's group of up to 30, who goes up and down on Friday (18+) |
| `/titles`, `/profile` | The titles you won, and your level, XP, streaks, badges, trivia stats and "delete my data" |
| `/groups` | Your groups: invite link and card, the next gathering, who's coming, the leaderboard, titles and memories |
| `/host-guide` | How to run a Sahra night (prints on one page) |
| `/remote/<code>` | The host's phone remote (paired from the TV lobby) |
| `/login` | Save your progress with an email (or Google), or sign in to your account on another device |
| `/night/<code>` | After the night: the titles with share buttons |
| `/admin`, `/admin/pilot` | Content review and the pilot numbers (admins only) |

**Kassa's lines** come from `content/kassa.ar.json`. They're imported into the `kassa_lines` table as drafts, and Kassa says only the ones an admin approved, for the room's mood (and Family lines on any night). Until a line is approved, the screens use the built-in copy from `messages/*.json`. English screens always use the built-in copy.

**Do you know me?** (3–12 players): each round one player is in the hot seat and secretly answers a question about themselves ("الصبح بتبلّش يومك بـ…"); everyone else guesses on their phone. A right guess is +100, and the hot seat gets +50 for each person who knew them. The questions in `content/knowme.json` are **drafts**: approve them in `/admin` (Content → أسئلة بتعرفني؟) before the game can start.

**Name them all** (solo, `/play/name-all`): a list and a timer, for example the 12 governorates of Jordan in 90 seconds. Type every one you know: +100 each, +500 for all of them, and mistakes cost nothing. The lists in `content/lists.json` are **drafts with no source**: add a source and approve them in `/admin` (Content → قوائم سمّيهم كلهم).

**Who wrote it?** (3–12 players): everyone secretly answers an approved secret prompt, then guesses who wrote each answer as they come up with no names. +100 for a right guess, +50 to the writer for each person who missed. Writers can skip or hide their own answer; answers are deleted when the game ends.

**True or made up?** (3–12 players, 5 rounds): the TV shows a strange true fact with a blank. Everyone writes a fake answer on their phone; then the real answer is mixed in with the fakes and everyone picks the one they think is true. Finding it is +200, and each person your fake fools is +100. The facts in `content/bluff.json` are **drafts with no source**: add a source and approve them in `/admin` (Content → حقائق صح ولا مألّفة؟) before the game can start.

**Mafia** (5–12 players): every phone gets a secret role (Mafia, the Mukhtar who protects, the Wise One who asks, and from 6–7 players Umm al-Arif who hears rumours and the Nosy Neighbour who watches). At night everyone picks on their phone, so nobody can tell who has a role; Kassa narrates on the TV. By day the table argues and votes. The TV never shows a role until the end. Points: surviving, saving, catching the Mafia, voting right and winning.

**Weekly leagues** (18+, from your birth year): every game's XP counts toward this week's league (Friday to Thursday, Amman time). You join a group of up to 30 at your tier with your first XP of the week. Every Friday the top 5 move up (Bronze → Silver → Gold → Diamond → Legend) and the bottom 5 move down; small groups move a third each way. The nightly job does the Friday move, and the league page does it too if the job hasn't run.

**Stickers (emotes)**: on a night, every phone has a sticker button in the corner. A sticker pops up on the TV and on everyone's phone with the sender's name. Players can send one every 2 seconds, teasing stickers only appear on Friends or Roast nights, and the host can switch stickers off from the TV.

**Shop** (`/shop`, bottom-nav tab): the game stays free; the shop is optional and cosmetic only. Tokens come free from playing (+25 per level, +5 per daily challenge, +30 per 7-day streak) or from fixed-price token packs (0.99 to 19.99 JOD, tax included). Tokens buy sticker packs, picture frames, Kassa outfits and a gold-lights TV theme. No mystery boxes, no stakes, no cashing out. Paying real money needs a saved account and a birth year showing 18+.

**Thermos (streak freeze):** 50 tokens in the shop, hold up to 2. If you miss a day of your daily streak, a thermos covers it when you come back and the streak carries on. It never changes a score.

Payments: only a **test provider** exists (`PAYMENTS_PROVIDER=test`, set by `npm run db:start` locally): its checkout page says "test mode" and moves no money. It is refused on Vercel production. Without a provider, token packs show "payments coming soon" and free tokens still work. A real provider needs your choice and approval, plus a webhook route that verifies its signature before calling `shop_order_paid`.

**Sounds** are made in the browser (WebAudio), so there are no sound files: a tick in the last 5 seconds, a ding for a right answer, a buzz for a wrong one, a fanfare at a reveal, and a pop when someone joins. Each screen has a mute button; the choice is remembered on that device.

### Try a room locally

1. On the laptop (the "TV"): http://localhost:3000/play/group → pick a game. The host screen opens with a QR code and a 4-digit code.
2. On phones on the same Wi-Fi, open `http://<laptop-ip>:3000/join/<code>` (or scan the QR code if it points at a reachable address). To simulate phones on one computer, use separate private windows.
3. Pick "ليلة الأسئلة بفرق", choose 5/10/15 questions and a difficulty, tap a player's team chip to move them, then "يلا نبدأ!". Phones answer; the TV reveals, shows the scoreboard, and ends with the winner.
4. Leave the app on a phone, lock it, or close the tab: everyone (host screen and other phones) sees "left the app" or "disconnected", and the host screen counts how many times each player left.

## Run locally

Requirements: Node 20.9+ (22 recommended) and Docker (for the local Supabase).

```bash
cd sahra
npm install
npm run db:start     # local Supabase in Docker: migrations + seed content, writes .env.local
npm run dev
```

Open http://localhost:3000 for Arabic, or http://localhost:3000/en for English. Try **العب الآن → فردي → ليلة الأسئلة**. The design guide is at `/design`.

- Sign-in emails (saving your progress at `/login`) don't leave your computer: open the local mailbox at http://127.0.0.1:54324 and click the link there, in the same browser.
- `npm run db:stop` stops the local stack; `npm run db:reset` wipes it and re-applies migrations + `supabase/seed.sql`.
- Without Supabase the pages still render, but games show "not connected to its database yet".
- To use a cloud project instead, copy `.env.example` to `.env.local` and fill it in (Project Settings → API).

## Set up Supabase (free tier)

1. Create a project at supabase.com.
2. In Authentication → Sign In / Providers, turn on **Allow anonymous sign-ins**. Leave the **Email** provider on (it's used for magic links).
   In Authentication → Rate Limits, raise **anonymous sign-ins per hour** from 30 to about 150: all phones at one gathering share the venue's Wi-Fi IP.
3. Apply the migrations. Either:
   - with the CLI: `npx supabase login`, then `npx supabase link --project-ref <ref>`, then `npx supabase db push`, or
   - paste each file in `supabase/migrations/` (in order) into the SQL editor.
4. Seed the content. Either:
   - `npm run content:import` (uses `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from `.env.local`), or
   - paste `supabase/seed.sql` into the SQL editor.

The second migration schedules the nightly job with `pg_cron`. If it isn't enabled, turn on the pg_cron extension under Database → Extensions and re-run that file.

## Content

Seed files live in `content/` and are validated by Zod (`lib/content/schemas.ts`):

| File | What | Status |
| --- | --- | --- |
| `questions.json` | 12 verified Arabic questions, plus English translations | Arabic `approved`; English `draft` (machine-translated, needs review) |
| `charades.json` | 15 charades words | `approved` |
| `prompts.json` | 5 secret prompts | `approved` |
| `traits.json` | 30 "Who among us?" traits | 5 given by the brief are `approved`; 25 drafted ones are `draft` |
| `kassa.ar.json` | Kassa's lines: 13 events × 3 moods × 5 lines | `draft`, for review |
| `blocklist.json` | Basic Arabic and English profanity list | — |

Commands:

```bash
npm run content:check    # validate
npm run content:sql      # regenerate supabase/seed.sql after editing content/
npm run content:import   # upsert into Supabase
```

Approved questions must have a `source_url`. Re-importing never turns approved content back into a draft.

## Create an admin

```bash
npm run admin:make -- you@example.com
```

This creates (or promotes) a confirmed admin account and prints a one-time sign-in link, which works even without email (locally). In production, set `SITE_URL` to your domain when running it, or simply sign in at `/admin` with an emailed magic link once the account is an admin.

- `/admin`: review and approve drafts (questions need a source; Kassa's lines, traits, prompts, charades words), resolve question reports, upload CSV/JSON.
- `/admin/pilot`: the pilot's go/no-go numbers per day and per room (rooms, average players, night length, replay rate, share rate, solo day-1/day-7 return).

## Tests

```bash
npm test             # unit tests (database tests are skipped without TEST_DATABASE_URL)
npm run db:test      # migration + RLS tests on a throwaway local Postgres (no Docker)
npm run build && npm run test:e2e   # Playwright: phone and 1280x720 host viewports (needs `npm run db:start`)
npm run ci           # lint + typecheck + content check + tests + build
```

`tests/e2e/pilot-night.spec.ts` plays a whole night in one room: 1 host screen and 3 phones play a full team-trivia game, go back to the lobby, switch to "Who among us?", play it to the end, and close the night. The other multi-device specs cover dropped phones, the charades secret word, vetoes and anti-cheat.

The solo e2e tests play real games against the local Supabase, using the seed answers to answer right or wrong on purpose, and include anti-cheat checks (fake timestamps, double submissions, forged rounds, other players' games).

GitHub Actions runs everything, including the database and e2e tests, from `.github/workflows/sahra-ci.yml`.

## Lighthouse (mobile, production build)

Measured with `next start` and Lighthouse's default mobile throttling:

| Page | Performance | Accessibility | Best practices |
| --- | --- | --- | --- |
| `/` | 87–89 | 100 | 100 |
| `/play/trivia` | 91 | 100 | 100 |
| `/join/<code>` | 92 | 100 | 96 |
| `/profile` | 99 | 100 | 100 |
| `/login` | 100 | 100 | 100 |
| `/play/sudden` | 90 | 100 | 100 |
| `/en` | 91 | 96 | 100 |

The PWA is installable (`app/manifest.ts` and the icons in `public/icons/`). To keep these numbers:

- Render the screen's text on the server, and let only the parts that need data wait for it. A "loading" screen in place of the page makes the first big paint wait for sign-in and an API call.
- Keep the layout the same size while loading (use "…" for values), so nothing jumps.
- Only the Arabic body font is preloaded. Lalezar and the Latin faces load on demand.

## Deploy to production (Vercel Hobby + Supabase Free)

1. **Supabase**: set up a project as in "Set up Supabase" above (anonymous sign-ins on, the rate limit raised, migrations applied, content seeded).
2. **Vercel**: import the GitHub repo and set **Root Directory** to `sahra`. The framework preset is Next.js; keep the default build command.
3. Add the environment variables (Production and Preview):
   - `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Supabase → Project Settings → API);
   - `SUPABASE_SERVICE_ROLE_KEY` (server only; never in the browser or the repo).
4. Deploy, then in Supabase → Authentication → URL Configuration, set the **Site URL** to the Vercel domain and add `https://<domain>/**` to the redirect URLs (admin and player sign-in links, Arabic and `/en`).
5. **Player accounts**: in Supabase → Authentication → Sign In / Providers, keep email on with **Confirm email** and **Secure email change** on, and turn on **Allow manual linking** (guests keep their progress when they link Google). The free tier's built-in mailer sends only a few emails an hour, which is fine for testing; for the pilot, add a free SMTP sender under Authentication → SMTP (ask before picking a paid one).
5b. **Shop payments stay off** in production (leave `PAYMENTS_PROVIDER` empty) until a real provider is chosen and the hosting moves to paid plans (the Vercel Hobby plan is for non-commercial use).
6. *(Optional)* **Google sign-in**: create an OAuth client in Google Cloud (free), add it under Providers → Google, then set `NEXT_PUBLIC_GOOGLE_SIGN_IN=1` in Vercel and redeploy. Without it, the Google button stays hidden.
7. Make yourself an admin: run `SITE_URL=https://<domain> npm run admin:make -- you@example.com` with `.env.local` pointing at the production project, then open the printed link.
8. In `/admin`, approve Kassa's lines, the traits and any translations you've checked. Nothing in draft is ever shown to players.
9. Smoke test on the real domain: open `/play/group` on a laptop, join with two phones on mobile data (not the same Wi-Fi), play one trivia round, and check `/admin/pilot` shows the room.
