# CLAUDE.md

This repo holds two unrelated things:

- **Repo root**: the static Synergetic Insights and Consulting website (plain HTML/CSS/JS, uploaded to GoDaddy). Don't touch it while working on Sahra.
- **`sahra/`**: **Sahra (سهرة)**, a bilingual Arabic/English party-games web app. Everything below is about Sahra. Run all commands from `sahra/`.

The full product spec is `sahra/docs/SAHRA_SPEC.md`. **The spec wins** over this file, over the prototypes in `sahra/docs/prototype-reference/` and over the screenshots in `sahra/design-reference/`. The screenshots are the source of truth for look and feel, not pixel-perfect specs.

## Product

- Party games for Arab gatherings, hosted by **Kassa (كاسة)**, a cheeky cartoon tea glass. Positioning: "العب، نافس، واضحك مع ناسك" / "Play, compete and laugh with your people."
- MVP for a 30-gathering pilot in Jordan: a TV/laptop **host screen** plus up to **12 phones** joining by QR code or 4-digit code (no download, no account for guests), and **solo** play on one phone.
- MVP games: Trivia Night (solo and team), Daily challenge, Sudden death, Charades (2 teams), Who among us? (from secret prompts).
- Phase 2 (don't build, don't block): picture quizzes, payments, native apps. Store XP now so leagues can read it later. Mafia was pulled forward at the user's request (Milestone 12).
- Kassa's moods (set by the host): **family (عيلة)** is the default and kid-safe, **friends (شلة)** is cheeky, **roast (تحفيل)** is opt-in only and needs the host to confirm everyone is 18+. Under-18 players get Family only. In the MVP, Kassa's lines come from `content/kassa.ar.json`, not an AI model.

## Hard rules

- **Free tiers only** (Vercel Hobby, Supabase Free). Ask before adding any paid service, API or library.
- **No invented facts.** Never write a trivia question and mark it approved. AI-drafted content (questions, translations, traits, Kassa lines) is saved as `status: "draft"` and is never shown to players until a human approves it. Approved questions must have a `source_url` (enforced by Zod and by a DB constraint).
- Don't copy other quiz sites' questions. Formats are fine.
- **Arabic first**: Arabic (RTL) is the default (`/`); English lives under `/en`. Every screen must work in both directions.
- Keep it simple: no microservices and no custom servers without approval.
- No cash prizes, paid entry or loot boxes anywhere.
- **Business model (the user's decision, after the MVP):** the game is free to play. Players may optionally buy items in a shop with real money, in the style of Jawaker: tokens, emotes and cosmetics. Fixed prices only (no random rewards or mystery boxes), no token stakes on games, no cashing out, and no real-money purchases for under-18s. Tokens never affect scores. The payment provider is not chosen yet; ask before adding one.
- Placeholder text is allowed only on `/privacy` and `/terms`, marked `TODO: lawyer review`.
- Build one milestone at a time (spec section 12). At the end of each: run the tests, show what works and how to try it, then wait for the user's "go".

## Stack

- Next.js 16 (App Router, `proxy.ts` instead of middleware, `cacheComponents` off) + TypeScript strict + Tailwind CSS v4 (tokens in `app/globals.css` `@theme`).
- This Next.js version has breaking changes compared with older training data. Read `sahra/node_modules/next/dist/docs/` before using an unfamiliar API.
- next-intl 4: `i18n/routing.ts` (locales `ar`, `en`; default `ar`; `localePrefix: "as-needed"`; no Accept-Language detection). Pages live under `app/[locale]/`. Use `Link`/`useRouter` from `@/i18n/navigation`.
- Supabase: Postgres, Auth (anonymous guests + email magic link), Realtime (broadcast + presence), RLS on every table. Clients are in `lib/supabase/` (`client.ts` browser, `server.ts` user and service-role, `proxy.ts` cookie refresh). The app still renders without Supabase keys.
- Zod 4 validates every message, API input and content file.
- Vitest (unit + DB) and Playwright (e2e, using the preinstalled Chromium; `@playwright/test` is pinned to match).
- PWA: `app/manifest.ts` plus icons in `public/icons/` (regenerate with `node scripts/make-icons.mjs`).

## Layout (`sahra/`)

```
app/[locale]/            pages (home, design guide, privacy, terms, ...); app/manifest.ts
components/              Kassa, WeddingLights, ui (Button, ButtonLink, Card, SpeechBubble), PhoneShell, ...
i18n/                    next-intl routing, request config, navigation
messages/ar.json, en.json  all UI strings (same keys in both; a test checks this)
lib/game/                pure game logic + scoring (no React or Next imports; 100% unit tested)
lib/realtime/            room channel helpers + Zod message schemas (protocol v: 1)
lib/content/             Zod content schemas, seed loader, text filter, seed SQL builder
lib/i18n/digits.ts       Arabic-Indic and Western digits, room codes
lib/supabase/            Supabase clients
content/                 seed JSON: questions, charades, prompts, traits, kassa.ar, blocklist
supabase/migrations/     SQL migrations (+ RLS); supabase/seed.sql is generated, never edit it by hand
scripts/                 content-import.ts, db-test.sh, make-icons.mjs
tests/unit, tests/db, tests/e2e
docs/                    SAHRA_SPEC.md, prototype-reference/, concept and launch PDFs
design-reference/        PNG screenshots of every screen
```

## Commands (from `sahra/`)

- `npm run db:start`: local Supabase in Docker (migrations + seed) and writes `.env.local`. `db:stop`, `db:reset`. In a cloud container, start Docker first with `dockerd &`.
- `npm run dev`: dev server on http://localhost:3000
- `npm test`: Vitest. DB tests run only when `TEST_DATABASE_URL` is set.
- `npm run db:test`: starts a throwaway local Postgres (no Docker) and runs the migration and RLS tests
- `npm run test:e2e`: Playwright against `next start` on port 3100. Run `npm run build` first.
- `npm run lint`, `npm run typecheck`
- `npm run content:check` | `content:sql` | `content:import`: validate seeds, regenerate `supabase/seed.sql`, or upsert into Supabase
- `npm run ci`: lint + typecheck + content + tests + build
- CI is `.github/workflows/sahra-ci.yml`, at the repo root.

## Conventions

- **No hard-coded UI strings** in `app/` or `components/`. Everything goes in `messages/*.json`; tests fail on Arabic in code or English JSX text. Content data (questions, Kassa lines) lives in `content/`.
- **Digits**: Arabic UI uses Arabic-Indic digits and English uses Western digits, through `formatNumber`/`formatPoints` in `lib/i18n/digits.ts`. Pre-format numbers before passing them to messages. **Room codes always use Western digits** (`roomCode()`, and render them in a `dir="ltr"` element).
- **RTL**: use logical Tailwind utilities (`ms-`, `me-`, `ps-`, `start-`, `rounded-es-`, ...). Never use left/right. Pointing icons (back arrows, chevrons, progress) get the `flip-rtl` class.
- **Design**: flat, with no gradients, no blurred shadows and no emoji. Cards and buttons use a 2px ink border (`ink-border`) and a 16–24px radius. Press-able things (buttons, game cards, answer options) use `chunky`: a 6px ink bottom edge that sinks on press; standout cards use `chunky-card`. The page background is a faint eight-point-star tile (in `globals.css`). Game cards show a flat illustration from `components/play/GameArt.tsx`.
- **Motion** (all off under `prefers-reduced-motion`): Kassa bobs, steams and blinks by default (`animated={false}` to stop it); the wedding lights twinkle; `anim-pop`, `anim-rise`, `anim-shake` classes; `<Confetti />` (`components/fx`) on right answers and every final screen; `<CountUp />` for scores (tests wait for `data-done="true"`). The selected state is a sunflower fill plus a 3–4px ink border (`ink-border-thick`). Touch targets are at least 44px and main buttons 56–64px (`Button size="lg" | "xl"`). Lalezar (`font-display` / `display-text`) is for titles, scores and big buttons; IBM Plex Sans Arabic (400/600/700) is for everything else.
- Colours: tomato `#E8412C` (wordmark, group actions, hard), sunflower `#FFC93C` (main actions, highlights, selected), chair `#12A6A0` (correct, medium, solo), ink `#2B1B17` (text, outlines, legend), cream `#FFF4DE` (page background), tea `#D9541E` (Kassa's tea only), muted `#6B5147` (secondary text), plus bulb green `#2E8B57` (lights only).
- `<Kassa mood size label />`: the expression is `neutral | cheeky | shocked | laughing | sad`. Pass a translated `label`, or omit it when Kassa is decorative. The clipPath id comes from `useId()`. `<WeddingLights variant="phone" | "wide" />` goes across the top of the home screen and host screens.
- Accessibility: use real `<button>`, `<a>` and `<label>` elements; put `aria-label` on icon-only buttons; text contrast at least 4.5:1; 3px turquoise focus ring (global). Never use colour alone: add a text label such as "صح" or "جوابك".
- Questions are **never readable by clients** (RLS), so the answer can't leak. Serve them through server routes that strip `answer_index`. Shuffle options on display, but store `answer_index` against the stored order.
- Writes to scores, answers, rooms, votes, prompt answers and events go through server route handlers with the service-role key, after Zod validation. Clients can update only `display_name`, `avatar_color`, `locale` and `birth_year` on their own profile (column grants).
- Re-importing content never downgrades an approved or retired item to draft.
- Banned "Who among us?" traits (appearance, religion, weight, health, family status) are never approved and never used.
- Text filter: `lib/content/textFilter.ts` with `content/blocklist.json` masks matches with `***` and flags the entry. Use it for player names and prompt answers.

## Solo trivia (built in Milestone 2)

- Pure logic: `lib/game/scoring.ts` (points, max score, XP, badges, `serverTimeLeft`/`countdownSeconds`), `lib/game/round.ts` (round building, option shuffle, 50:50, daily pick, `acceptProposedRound`), `lib/game/soloTrivia.ts` (reducer: `question → reveal → … → finished`), `lib/game/dayStreak.ts` (daily play streak, Amman calendar day).
- Server: `POST /api/solo` (actions: start, state, answer, fifty, next, report) → `lib/server/solo.ts`. The state lives in `games.progress` (players can't read it). Every step goes through `solo_commit` (optimistic `games.version`, so replays can't score twice), and the end goes through `solo_finish` (score, XP, badges, streak in one transaction).
- `GET /api/solo/catalog` returns question metadata only (no text or answers) plus the player's recent and reported ids. The setup screen previews the exact round with `buildRound`, so "highest possible score" is exact; the server re-checks the ids with `acceptProposedRound`.
- Timing: the countdown shows `ceil(remaining)`, so 0 = timeout and scores 0. The server measures from the request's arrival time, with a 1.5 s grace.
- Profile: `GET/PATCH/DELETE /api/me`. Names pass the text filter, and DELETE removes the auth user (cascade).
- The daily challenge is the same question for everyone each Amman day (`daily_challenges`), one attempt per player (unique index). English players get its approved `-en` translation if there is one.
- `lib/server/events.ts` `logEvent()` is the analytics writer (best effort, never throws).

## Real-time rooms

**Built in Milestone 3:**
- **API.** `POST /api/rooms` creates a room (host = caller). `GET /api/rooms/[code]` returns room info; seats are listed only to the host and seated players. `POST /api/rooms/[code]/join` takes a seat: it needs consent, rejoins by account (or device id + name), refuses removed players, allows at most 12, and lets under-18s join only Family nights. `POST /api/rooms/[code]/host` handles mood (roast needs `roastConfirmed`), game, remove and end. The logic is in `lib/server/rooms.ts`.
- **Channels are private** (Realtime Authorization). The `realtime.messages` policies use `public.can_use_room_topic(topic)`:
  - `room:CODE` is open to the host and seated players;
  - `room:CODE:p:SEAT_ID` is open to that seat's owner only (not even the host), for charades words and Mafia roles.
- **Clients may only publish presence.** Every broadcast is sent by the server (`httpSend` with the service role), so players can't forge game or host messages.
- **Fair play: disconnections are public.** Each client tracks presence `{ role, seatId, status: "active" | "away" }`, where "away" means the page is hidden (app switch or screen lock). It untracks on `pagehide`. Everyone runs the same pure tracker (`lib/realtime/presence.ts`): statuses are active / away / offline, with notices ("X left the app", "X disconnected", "X is back") and per-seat away counts. The host also shows as `host`. UI: `components/room/Presence.tsx` (`ConnBadge`, `PlayerList`, `ConnToasts`, `SelfConnBanner`). Hook: `lib/realtime/useRoomChannel.ts`. Keep this visible in every game screen (host and phones).

**Team trivia (Milestone 4).** The host screen drives the flow and the server checks and scores every step:
- `lib/game/teamTrivia.ts` is the pure reducer: `lobby → question → reveal → scoreboard → … → final → lobby`. It covers `balanceTeams`, `finalResults`, and late joiners entering at the next question. Removed players stop counting. Members who don't answer (or are disconnected) score 0 and still count in their team's average, so leaving never helps.
- `lib/server/roomGame.ts` and the routes:
  - `GET /api/rooms/[code]/game`: the public view, members only;
  - `POST /api/rooms/[code]/game`: commands. The host sends `start`, `advance`, `lobby`, `team` and `balance`; any member may send `timeup`;
  - `POST /api/rooms/[code]/answer`: a phone's answer, timed by the server on arrival.
- Where state lives: `rooms.game_state` holds the full state and is unreadable by clients (column grants). Answers wait in `room_pending_answers`, where clients have no access at all.
- Each state change runs through `room_commit` (optimistic `rooms.state_version`). The reveal runs through `room_reveal_commit`, which also writes the scored `answers` rows and bumps question counters. The end runs through `room_game_finish`, which writes `scores` and adds profile XP.
- The reveal fires when everyone has answered, or on `timeup` once 15 s have passed. Any phone can send `timeup`, so the game continues if the TV drops.
- Broadcasts: `state` (the full `TeamPublicView`, with no answer before the reveal) and `answered` (who answered, never what). Clients keep the newest state by `serverNow` (`lib/rooms/useRoomGame.ts`).
- On every channel (re)subscribe, clients re-fetch the room and game (`onSubscribed`), so a missed broadcast can't leave a screen stale.
- UI: `components/trivia/HostTrivia.tsx` (TV) and `PhoneTrivia.tsx`. Connection badges and toasts stay visible during the game.
- No jokers in team mode (MVP).

**Charades (Milestone 5).**
- **Logic:** `lib/game/charades.ts` is the pure reducer: `lobby → turn_ready → turn_active → turn_summary → … → final`. There are 2 teams × 3 rounds = 6 turns of 60 s, alternating teams, with the actor rotating within each team.
- **Scoring:** a guessed word scores `charadesPoints` (100/200/300). Each turn allows 3 skips worth 0. A steal claims only the word just skipped, for half points (`stealPoints`), until the next action; it's also allowed on the turn summary.
- **Deck:** skipped words that weren't stolen, and the unfinished word, go back into the deck. A turn ends early if the deck runs out.
- **Controls:** the host or the current actor can begin, got_it, skip and steal; any member can send `timeup`.
- **Server:** `lib/server/charadesGame.ts`, reached through the same `/api/rooms/[code]/game` route. `RoomGameService` dispatches on `rooms.game`.
- **The word is private:** it's sent only on the actor's private channel (`room:CODE:p:SEAT`, a `secret` event), and `GET /api/rooms/[code]/secret` re-syncs it for the actor only. Public state never contains the current word, and skipped words stay hidden until stolen or the turn ends.
- **Final:** each player's points equal their team's score (for XP).
- **UI:** `components/charades/*`.
- **Team names** (all team games): فريق الشاي / فريق القهوة (Team Tea / Team Coffee), as in the designs.

**Secret prompts + Who among us? (Milestone 6).**
- **Logic:** `lib/game/whoAmongUs.ts` is the pure reducer: `lobby → prompts_collect → vote_open → reveal → … → final`. It also has `tallyVotes`, `buildWhoRounds` and `whoFinal`. The game needs at least 3 players and plays up to 8 rounds, with a 20 s vote each.
- **Two round kinds:**
  - **trait:** "مين فينا… {trait}؟". The top-voted player gets the trait as a title, saved to `titles` (with the room's group if any); a tie gives every tied player the title.
  - **answer:** a secret answer shown anonymously ("مين فينا كتبها؟"). The reveal names the author, except when they vetoed.
- **Scoring:** voters for the top-voted player (any tied player) get +100. Self-votes are refused (API and DB check).
- **Veto:** only the author can tap "تخطّى العرض". They learn the answer is theirs through a `my_answer` secret on their private channel. Before the reveal, a veto cancels the round (no points, answer removed, author never shown). After the reveal, it hides the answer and the author; the points stand.
- **Secret prompts:**
  - `GET/POST /api/rooms/[code]/prompts`, available from the lobby card (`/join/[code]/prompts`) or inline during `prompts_collect`. Prompts are approved, Arabic, and allowed by the room's mood (`mood_min`), so the "friends" seed prompt is skipped on Family nights.
  - Answers pass the text filter; flagged answers are never used. There's one answer or skip per prompt (unique index). The TV sees progress counts only; answers are deleted after 30 days by the nightly job.
- **Votes:** `POST /api/rooms/[code]/vote`, stored in `votes` (one per voter per round). The reveal fires when everyone has voted, or on `timeup`.
- **Server and UI:** `lib/server/whoGame.ts`; `components/who/*`, including the animated `VoteBars` (top in tomato, others in sunflower, counts as text with Arabic plural forms).
- **Titles page:** `/titles` (bottom-nav tab الألقاب) lists the titles from rooms you were in (RLS).
- **Kassa's lines** at the reveal: an approved `vote_reveal_winner`/`vote_reveal_tie` line, or the built-in copy ("{name}، الشعب قال كلمته!", the brief's own example). See Milestone 8.

**Sharing, analytics and admin (Milestone 7).**
- **Story images (1080×1920)** are drawn in the browser with Canvas 2D (`lib/share/story.ts`, `components/share/ShareButton.tsx`). This deliberately departs from the spec's "Next.js ImageResponse": satori crashes on Lalezar's Arabic ligatures (e.g. "با"), and stripping them breaks lam-alef and letter positions. The browser shapes Arabic correctly with the app's own fonts.
  - Card kinds: `result` (solo, team and charades finals) and `title` (Who-among-us titles).
  - Sharing uses `navigator.share` with the PNG file where supported; otherwise it shows a preview with a "save" link.
  - Kassa is drawn from `kassaSvgString()`, which must stay in sync with `<Kassa>`.
- **End of night:** when the host ends the room, the TV shows totals, title cards and a QR code to `/night/[code]`. That page lists the night's titles with share buttons, for people who were there (`GET /api/rooms/[code]/night`).
- **Analytics:** server-side `logEvent()` for everything. Clients can log only `share_clicked` and `share_image_generated` (`POST /api/events`, whitelisted). Solo "play again" sends `again: true`, which logs `play_again_clicked`. `room_ended` records duration, players and games.
- **Pilot dashboard:** `public.pilot_metrics(from, to)` (SQL, service role only) computes, per Amman day and per room:
  - rooms created, average players, average night length;
  - replay rate (% of rooms with 2+ games);
  - share rate (% of players who finished a game that day and shared);
  - solo day-1 and day-7 return, by first solo game day.

  `/admin/pilot` shows these numbers.
- **Admin:**
  - Sign-in is an email magic link at `/admin`. `npm run admin:make -- email` creates or promotes a confirmed admin and prints a one-time link (`lib/admin/ensureAdmin.ts`). `/auth/callback` accepts `?code`, `?token_hash&type` or `#access_token`.
  - Every admin API route checks `profiles.is_admin` (`lib/server/admin.ts`).
  - Content review covers questions, traits, prompts, charades and `kassa_lines`: approve, retire, or back to draft. Questions need a source to be approved; banned traits are never approved.
  - Reports: resolve, or retire the question.
  - Upload: CSV or JSON, validated row by row with the content Zod schemas, never downgrading approved content.
  - `AuthBootstrap` (anonymous guest sign-in) is skipped on `/auth/*` and `/admin*`, so it can't overwrite an admin's session.
- **Kassa's lines** are now imported into `kassa_lines` (id `event:mood:n`, drafts) for approval in the admin; Milestone 8 wires the approved ones into the games.

**Pilot polish (Milestone 8).**
- **Kassa's lines:**
  - `lib/kassa/lines.ts` `pickKassaLine(lines, event, mood, seed, vars)` picks an approved line deterministically by seed. It tries the room's mood, then Family (never a cheekier mood than asked), and skips lines that need a `{name}`/`{points}` the caller doesn't have.
  - `lib/kassa/useKassa.ts` loads the approved Arabic lines once and returns `say(event, mood, seed, vars)`. When no approved line fits (and always in English), it falls back to `messages` `kassaSays.{event}.named|plain`.
  - Wired into solo (question reveal, results), host trivia, charades and Who-among-us (`data-testid="kassa-line"`). Host screens pass `room.mood`.
- **Sounds:** `lib/sound.ts` synthesizes them with WebAudio (no files): `tick`, `correct`, `wrong`, `reveal`, `join`. `<SoundToggle />` is the mute button (saved in localStorage `sahra:sound`).
- **Performance (Lighthouse mobile ≥85):**
  - Pages render their text on the server. Don't replace a whole screen with "loading" while waiting for sign-in or an API call; only the parts that need the data wait, and they keep their size ("…" values), so there's no layout shift.
  - Examples: `TriviaSetup` (only the categories wait for the catalog), `ProfileScreen` (forms render at once), `JoinRoom` (the join form shows while the room check runs). Data that arrives late never overwrites what the user already typed.
  - Fonts: only Plex Arabic is preloaded (`subsets: ["arabic"]`); Lalezar has `preload: false`. Latin faces still load on demand through `unicode-range`.
- **Full-night e2e:** `tests/e2e/pilot-night.spec.ts` (1 host + 3 phones: team trivia, then "Who among us?" in the same room, then close the night).

**Levels, accounts and the new look (Milestone 9).**
- **Levels:** `lib/game/levels.ts` (pure, tested) derives the level from `profiles.total_xp`; it's never stored. Level n→n+1 costs `100 + 50·(n−1)` XP, capped at 100. Ranks: newcomer 1, regular 5, star 10, expert 20, legend 35, king 50 (`messages` `levels.ranks.*`). UI: `components/level/LevelBadge.tsx` (`LevelBadge` ring, `XpBar`) and `PlayerCard` (home). Solo results re-read the profile after the finish and celebrate a level-up (`data-testid="level-up"`).
- **Accounts:** `/login` (`components/account/LoginScreen.tsx`, `lib/account/client.ts`).
  - A guest saves their progress with `updateUser({ email })`: same user id, so all XP and history stay. Google uses `linkIdentity` (needs `enable_manual_linking`) and shows only when `NEXT_PUBLIC_GOOGLE_SIGN_IN=1`.
  - "I have an account" sends a one-time link (`signInWithOtp`); the guest progress on that device is left behind (accounts are never merged). An email that's already taken offers to sign in instead.
  - Links land on `/auth/callback?next=/profile`. The browser client exchanges `?code` itself, so the callback only waits for `getSession()`. Links must be opened in the same browser (PKCE).
  - Email confirmation is on (locally too), so nobody can claim an address they don't own. Locally every email lands in Mailpit at http://127.0.0.1:54324 (`tests/e2e/account.spec.ts` reads it).
  - `/api/me` returns `email` for signed-in players. Sign out reloads into a fresh guest.

**Emotes (Milestone 10).**
- **Catalog and rules:** `lib/game/emotes.ts` (pure, tested). Our own flat stickers (no emoji): word stickers (text in `messages` `emotes.items.*`) and Kassa faces. Each has a `mood` (never shown in a cheekier room than it allows) and a `pack` (`free`, or a shop sticker-pack item id that the player must own; the server checks `owned_items`). 6 Family stickers + 2 Friends-only teasing ones are free; 2 shop packs add 6 more.
- **Server:** `POST /api/rooms/[code]/emote` → `RoomService.emote()`. Only seated players; refused when the host turned stickers off (`rooms.emotes_enabled`, host action `emotes`), when the mood doesn't allow it, or within 2 s of that seat's last sticker. The rate limit is one atomic UPDATE in `public.emote_claim(seat, gap_ms)` (service role only), so two quick taps can't both pass. Then it broadcasts `emote` `{ key, seatId, emote }` and logs `emote_sent`.
- **UI:** `components/emotes/*`. Phones: a sticker button in the bottom-end corner (`EmoteTray`, lobby and every game screen) showing only tonight's allowed stickers. TV and phones: `EmoteLayer` pops stickers with the sender's name in a band across the top-middle (under the lights), for 3.2 s, max 8 at once (`useFloaters`). It must never cover a question, the answers or a connection badge. The host's switch is in the lobby and in the game header (`HostEmotesToggle`).

**The shop (Milestone 11).**
- **Catalog and rules:** `lib/game/shop.ts` (pure, tested). Token packs (`TOKEN_PACKS`, fixed prices in fils, tax included) and items priced in tokens (`SHOP_ITEMS`: sticker packs, frames, Kassa outfits, TV themes). `checkBuy`, `checkEquip`, `canPayMoney` (guest → `needs_account`, no birth year → `needs_birth_year`, year difference ≤ 18 → `minor`), and `earnedRewards` (free tokens: +25 per level from 2, +5 per daily challenge, +30 per 7 days of streak, each with a stable ref). Names are in `messages` `shop.*`.
- **Database** (`20261229000000_shop.sql`): `wallets` (balance + equipped frame/outfit/theme), `wallet_ledger` (unique `(profile, reason, ref)`, so nothing is credited twice), `owned_items`, `shop_orders` (kept with the person link removed on "delete my data"). Players read only their own rows and write nothing. All writes go through service-role functions: `wallet_grant` / `wallet_grant_many`, `shop_buy` (locks the wallet row: 'ok' / 'owned' / 'poor'), `shop_equip`, `shop_order_paid` (pending → paid once, then credits).
- **Server:** `GET/POST /api/shop` → `lib/server/shop.ts` (`visit` credits new rewards first; actions `buy`, `equip`, `order`, `test_pay`). `GET /api/shop/orders/[id]` (own orders only). Events: `tokens_earned`, `item_bought`, `item_equipped`, `order_created`, `order_paid`, `order_cancelled`.
- **Payments:** `lib/server/payments.ts` `getPaymentProvider()`. Only the test provider exists (`PAYMENTS_PROVIDER=test`, refused when `VERCEL_ENV=production`); its checkout is `/shop/checkout/[id]` and says "test mode". No provider → packs show "coming soon". Adding a real one needs the owner's approval: implement `createCheckout` and a webhook route that verifies the signature, then calls `shop_order_paid`.
- **UI:** `components/shop/*` and `lib/shop/client.ts` (`useShop()`, one shared state). The shop page, frames on `FramedAvatar` (home card), outfits on Kassa (`<Kassa outfit>`, `MyKassa` on home; not drawn in share images), the gold theme on the host's `WeddingLights palette="gold"`, owned sticker packs in the tray, and the token balance on the home card. Kassa says the shop's intro in a speech bubble, so the page paints its main text at once (Lighthouse 100).
- Tokens never change scores, timers or results.

**Mafia (Milestone 12, pulled forward from Phase 2 at the user's request).**
- **Logic:** `lib/game/mafia.ts` is the pure reducer (`lobby → roles → night → morning → day → verdict → night … → final`), 5–12 players.
  - Roles (`roleDeck`): Mafia (1 up to 7 players, 2 up to 10, else 3), المختار (protects one player a night, never the same one two nights running, may protect himself), الحكيم (asks about one player: Mafia or not), أم العريف from 6 players (each morning: "one of these two is Mafia", always one Mafia + one other), الجار الفضولي from 7 (learns whether the player they watched went out: had an active role and made a real choice), the rest villagers.
  - **Everyone picks at night** (villagers and أم العريف pick a "hunch" that does nothing), so nobody's tapping gives a role away. The night resolves when every living player has chosen, or on `timeup` after 45 s. The Mafia's target is the plurality of their picks; a tie goes to the earliest seat.
  - **Day:** 150 s; vote for a player or skip. Exile only a single top choice with more votes than the skips. The verdict says publicly whether the exiled player was Mafia.
  - **Win:** the village when no Mafia are left; the Mafia when they are as many as everyone else.
  - **Points** (`POINTS`, shown as the "نقاطك بهالجولة" log): survive a night +100, the Mukhtar's save +150, the Hakim finding a Mafia +150, a non-Mafia vote for a Mafia +100, village win +200 / Mafia win +300 to the whole team. XP = points / 10 through `room_game_finish`.
- **Server:** `lib/server/mafiaGame.ts`, dispatched by `RoomGameService`. Host commands: `start`, `advance` (roles → night, morning → day, verdict → next night), `lobby`; any player: `ready` (seen my role), `timeup`. Choices: `POST /api/rooms/[code]/act` `{ phase, round, target | null }`, checked against the player's role (`validNightTarget`, `validDayVote`) and stored one per player per phase in `mafia_actions` (`20261230000000_mafia.sql`, RLS on, no client access at all), so a dozen phones acting at once never clash on `state_version`.
- **Secrets:** each player's `mafia_role` secret (role, Mafia partners, the partners' picks tonight, notes from الحكيم / الجار / أم العريف, the Mukhtar's last protect, my current choice) goes on their private channel at the start, after every night and to the Mafia partners on every pick; `GET /api/rooms/[code]/secret` re-syncs it. The public `MafiaPublicView` has who's alive, who has chosen (never what), the role counts, the morning and verdict news, and the roles only at the final.
- **UI:** `components/mafia/*`. TV: Kassa narrates (night lines on dark ink), roster with connection badges, "chose" chips, timers, morning/verdict banners, "who was who" at the end. Phones: tap to see your role (sunflower card, Mafia in tomato), hide it, pick, vote, notes, the out state and the points log. Stickers and connection badges stay on every screen.

**Weekly leagues (Milestone 13, Phase 2 pulled forward).**
- **Rules:** `lib/game/leagues.ts` (pure, tested). Tiers 1..5 = Bronze, Silver, Gold, Diamond, Legend. A week runs Friday 00:00 → Thursday 24:00, Amman time (`leagueWeek`, `leagueWeekEnd`). League points = XP earned that week from every game (summed from `scores`, never stored twice). Groups hold up to 30. Every Friday the top 5 go up and the bottom 5 go down; in small groups a third each way (`zoneSizes`: up = min(5, ceil(n/3)), down = min(5, floor(n/3))), nobody above Legend or below Bronze (`tierZones`). Ranking: most XP, then who joined first. **18+ only** (`leagueAccess`: no birth year → `needs_birth_year`, year difference ≤ 18 → `minor`, the shop's rule).
- **Database** (`20261231000000_leagues.sql`): `league_players` (tier), `league_groups` (week, tier, resolved_at), `league_members` (one per player per week; final rank, XP and result after the Friday). RLS on, no client access. A trigger on `scores` calls `league_enter` (eligible + XP this week → this week's group for their tier, under an advisory lock so groups never pass 30). `league_resolve()` (idempotent, oldest week first, sets the tier from the group's tier) runs in `nightly_maintenance` and lazily from `league_enter`. `league_standings(group)` returns names, colours and week XP.
- **Server:** `GET /api/leagues` → `lib/server/leagues.ts` (`LeagueView`: access, tier, week end, my rank and XP, zones, the group's standings by display name, colour and frame only — no ids — and last week's result).
- **UI:** `/leagues` (`components/leagues/LeagueScreen.tsx`, `TierBadge`: a flat shield per tier with 1–5 stars, so it never relies on colour), a league row on the home `PlayerCard`, and a link on the solo results (replacing the spec's placeholder). Last week's move is celebrated (confetti for up) until the next Friday.

**Do you know me? (بتعرفني؟, Milestone 14, Phase 2 pulled forward).**
- **Rules:** `lib/game/knowMe.ts` (pure, tested): `lobby → answer_open → reveal → … → final`, 3–12 players. Each player takes the hot seat once (random order, up to 8 rounds). In 20 s the hot seat secretly answers a question about themselves (2–4 choices) while everyone else guesses; the reveal fires when everyone has picked or on `timeup`. A right guess is +100, the hot seat gets +50 per person who knew them; a hot seat who doesn't answer voids the round. Late joiners join at the next round; rounds of players who left are skipped.
- **Content:** `content/knowme.json` (`knowMeSchema`: `knowme-NNNN`, text, 2–4 options, `mood_min`), table `knowme_questions` (`20270101000000_knowme.sql`, no client access). The 16 seed questions were AI-drafted and are **drafts**: an admin approves them under "أسئلة بتعرفني؟" before they can play; with none approved the host sees "no approved questions". Seed SQL, import, admin review and CSV/JSON upload (`options` as `a|b|c`) all cover it. Questions are Arabic; the room's mood filters them.
- **Server:** `lib/server/knowMeGame.ts` via `RoomGameService`; picks go to `POST /api/rooms/[code]/pick` `{ index, choice }` and are stored one per player per round in `knowme_picks` (no client access). The public `KnowMePublicView` says who has picked, never what, until the reveal; a phone re-syncs its own pick through the `know_me_pick` secret.
- **UI:** `components/knowme/*` (TV: hot-seat banner, question, options, who picked with connection badges, the reveal with who guessed what and Kassa's line, final standings and "easiest to read"; phones: tomato hot-seat screen or guess screen, result and points). Arabic counts use ICU plural forms (`{count, plural, …}` with a pre-formatted `countText`).

**Streak freezes (الترمس, Milestone 15, Phase 2 pulled forward).**
- **Rules:** `lib/game/dayStreak.ts` (pure, tested). A freeze covers one missed day of the daily play streak; hold at most `MAX_FREEZES` (2). They're used only when the player comes back and every missed day can be covered (`nextDayStreak(prev, today, freezes)` → `freezesUsed`); a longer gap resets the streak and keeps the freezes. Covered days count as streak days, so the streak's start date (the key of the shop's streak rewards) never moves. `visibleDayStreak(prev, today, freezes)` keeps showing the streak while freezes can still cover the gap.
- **Shop:** `STREAK_FREEZE` in `lib/game/shop.ts` (50 tokens, fixed; not a cosmetic, it never changes a score). Action `buy_freeze` → `shop_buy_freeze(profile, price, max)` ('ok' / 'full' / 'poor', wallet row locked, one ledger row per purchase). `wallets.streak_freezes` (0–2, `20270102000000_streak_freeze.sql`); players read it, write nothing.
- **Use:** `solo_finish(..., p_freezes_used)` takes them from the wallet in the same transaction; if they're gone (a race) the streak resets instead. Event `streak_frozen`.
- **UI:** `components/shop/Thermos.tsx` (flat thermos), the shop card ("عندك N من ٢"), the profile line ("فاتك يومين، والترامس رح تحفظ سلسلتك…", from `/api/me` `freezes` / `missedDays`), and the solo results chip (`data-testid="freeze-used"`).

**True or made up? (صح ولا مألّفة؟, Milestone 16, Phase 2 pulled forward).**
- **Rules:** `lib/game/bluff.ts` (pure, tested): `lobby → write_open → pick_open → reveal → … → final`, 3–12 players, 5 rounds. A true fact with a blank; in 60 s everyone secretly writes a fake answer (`checkEntry`: 1–40 characters, never the real answer, compared loosely by `normalizeAnswer`). Then the truth, every distinct fake (identical fakes merge, both authors share) and enough of Kassa's decoys (at least 3 options) are shuffled (`buildOptions`), and in 25 s everyone picks the one they think is real (never their own: `pickableBy`). Finding the truth +200; each player your fake fooled +100. Each phase closes when everyone is done or on `timeup`.
- **Content:** `content/bluff.json` (`bluffSchema`: `bluff-NNNN`, text with `____`, answer, 2–3 decoys, `mood_min`, `source_url`), table `bluff_facts` (`20270103000000_bluff.sql`; a DB check refuses an approved fact without a source). These are facts: the 14 seed facts were AI-drafted, have **no source and are drafts**. An admin adds a source and approves them under "حقائق صح ولا مألّفة؟" (the approve route refuses without one, as for trivia questions). Seed SQL, import (keeps a source added in the admin), admin review and CSV/JSON upload (`decoys` as `a|b`) all cover it.
- **Server:** `lib/server/bluffGame.ts` via `RoomGameService`; phones post to `POST /api/rooms/[code]/bluff` `{ action: "write", index, text }` or `{ action: "pick", index, choice }`. Fakes go through the text filter (flagged ones are refused) into `bluff_entries`, picks into `bluff_picks` (one per player per round, no client access). The public `BluffPublicView` shows who has written or picked (never what) and, while picking, only the option texts: no truth flag, no authors. The `answered` broadcast's index is `index * 2` (writing) or `index * 2 + 1` (picking). Each author gets a `bluff_mine` secret (their fake, their option indexes, their pick).
- **UI:** `components/bluff/*` (TV: the fact with a blank, timers, who wrote/picked with connection badges, then the options, and at the reveal the truth, who wrote each fake or "تأليف كاسة", who picked what, Kassa's line, final standings and the best faker; phones: write form with errors, options with your own greyed out, result and points).

**Name them all (سمّي الكل, Milestone 17, Phase 2 pulled forward).**
- **Rules:** `lib/game/nameAll.ts` (pure, tested): a list ("محافظات الأردن") and a timer (30–180 s). Each typed name that matches an unfound item (its name or an alias, loosely by `normalizeAnswer` in `lib/game/normalize.ts`, shared with "True or made up?"; it ignores diacritics, alef/ya/ta-marbuta forms, the hamza and a leading "ال") scores +100; all of them +500. Wrong guesses cost nothing. Over when the timer plus 1.5 s grace runs out or everything is found.
- **Content:** `content/lists.json` (`nameAllListSchema`: `list-NNNN`, title, seconds, 3–30 items with aliases, `source_url`), table `name_lists` (`20270104000000_name_all.sql`, no client access: the items are the answers; approved needs a source, DB check). The 7 seed lists are AI-drafted **drafts without sources**; approve them under "قوائم سمّيهم كلهم". CSV upload: `items` as `name;alias|name2`.
- **Server:** `POST /api/name-all` (start, state, guess, finish) → `lib/server/nameAll.ts`. It runs on the solo machinery: `games` type `name_all`, state in `games.progress`, every find through `solo_commit` (optimistic version), the end through the shared `lib/server/soloFinish.ts` `finishSoloGame()` (score, XP, badges, day streak with freezes; solo trivia uses it too). Guesses are timed by arrival. Items reach the phone only once found, or at the end (`missed`). Start prefers a list the player hasn't played in 30 days.
- **UI:** `/play/name-all` (`components/nameAll/NameAllGame.tsx`): Kassa's intro and rules (server-rendered), then the title, timer, input that keeps focus, feedback (found / already / not on the list), found chips and empty slots; results with the score, found and missed, XP, streak. A refresh resumes the game, or shows its results if the time ran out meanwhile.

**More badges (Milestone 18, Phase 2 pulled forward).**
- **Catalog:** `lib/game/badgeCatalog.ts` (17 badges, groups start / solo / group; no game imports, so the profile stays light). Names in `messages` `badges.*`, how to earn them in `badgeHints.*` (a unit test checks both languages).
- **Rules:** `lib/game/badges.ts` (pure, tested): `first_night` (first group game), `team_mvp` (top individual score in team trivia, ties share, only if someone scored), `charades_winner` (winning team, not on a draw), `title_holder` (got a title in Who among us?), `mind_reader` (right about every hot seat, 2+ real rounds), `truth_seeker` (found the truth every round, 3+ rounds) and `best_faker` (`bestLiar`) in True or made up?, `mafia_survivor` (alive villager on a village win), `mafia_boss` (Mafia win), `list_master` (a whole list in Name them all), `streak_saver` (a thermos saved the streak). Badges never change points.
- **Server:** every room game's finish builds its `scores` rows with `RoomGameService.scoreRows(entries, extra)`, which adds `first_round` / `first_night` and sorts by the catalog. Solo trivia and Name them all add `soloExtraBadges`.
- **UI:** the profile shows the whole collection ("N من ١٧"): earned badges on sunflower with a coloured `BadgeMedal`, locked ones dashed with the hint.

**Who wrote it? (مين كتبها؟, Milestone 19, Phase 2 pulled forward).**
- **Rules:** `lib/game/whoWrote.ts` (pure, tested): `lobby → write_open → guess_open → reveal → … → final`, 3–12 players, 2 approved secret prompts (`prompts`, filtered by mood). In 60 s everyone secretly answers (1–80 characters, text filter; flagged answers are refused). Then up to 6 answers per prompt come up one at a time with no name; in 20 s everyone guesses who wrote it. Right guess +100; the author +50 per wrong guess. Every timed phase has its own `stage` (requests, `timeup` and the `answered` broadcast use it).
- **Anonymity:** the author's phone learns the card is theirs through the `who_wrote_mine` secret and taps "تمام" (stored as a guess of their own seat), so the TV's "who's done" list never gives them away. The author can skip the card before the reveal (cancelled: no points, no name) or hide it after (text and name hidden, points stand), the "veto my own answer" rule.
- **Server:** `lib/server/whoWroteGame.ts` via `RoomGameService`; phones post to `POST /api/rooms/[code]/who-wrote` `{ action: "write" | "guess" | "veto", stage, … }`. Answers in `who_wrote_entries`, guesses in `who_wrote_guesses` (`20270105000000_who_wrote.sql`, no client access); both are deleted when the game ends, and the stored final state keeps no answer text. Badge `poker_face` (fooled the most).
- **UI:** `components/whoWrote/*` (TV: prompt, card, who's done with connection badges, the reveal with who guessed whom and Kassa's line, standings and the poker face; phones: write form, guess buttons, the author's keep / skip card, results).

**Country cup (كأس الدول, Milestone 20, Phase 2 pulled forward; rules are my default, the owner may change them).**
- **Rules:** `lib/game/countryCup.ts` (pure, tested): `profiles.country` is one of the Arab League's 22 codes (`COUNTRIES`, names in `messages` `countries.*`), optional. Each league week (Friday → Thursday, Amman) countries rank by **average XP per active player** (XP > 0 that week); a country needs `MIN_ACTIVE` (3) active players to be ranked (`rankCup`); the winner is a single rank 1 (`cupWinner`). Only per-country totals are shown (no names), so it's open to every age.
- **Database** (`20270106000000_country_cup.sql`): `profiles.country` + `country_changed_at`; players update `country` themselves (column grant), and a trigger refuses a change within 30 days of the last (`country_locked`; the first pick is free). `country_cup(week)` (service role only) sums the week's XP per country.
- **Server/UI:** `GET/PATCH /api/cup` → `lib/server/cup.ts` (`CupView`: week end, my country and lock, my XP this week, standings, last week's winner). `/cup` (`components/cup/CupScreen.tsx`, `CupIcon`) and a link on the home `PlayerCard`. Event `country_set`.

**Map quiz (وين على الخريطة؟, Milestone 21, Phase 2 pulled forward).**
- **Rules:** `lib/game/mapQuiz.ts` (pure, tested): 10 regions of a map, 10 s each; tap the named one. Right = 100 + 10 per whole second left, wrong or timeout 0, all right +300 (badge `map_master`). Timed by arrival with a 1.5 s grace that never adds points.
- **Content:** `content/maps.json` (`mapSetSchema`: `map-NNNN`, title, size, regions with id, Arabic and English name, SVG path, centre, `small`), built by `node scripts/make-maps.mjs admin1.geojson` from **Natural Earth** (public domain; source URL stored). Table `map_sets` (`20270107000000_map_quiz.sql`, no client access, approved needs a source). Two maps, both **drafts** (approve under "خرائط وين على الخريطة؟", the admin shows the map with names): `map-0001` Jordan's 12 governorates, and `map-0002` the 22 Arab League countries (names as in `countries.*`). **Borders (the owner's decision):** Palestine is drawn whole (Natural Earth's Israel shape is merged into it), the Golan is in Syria, Western Sahara is in Morocco and Somaliland in Somalia (Natural Earth's Palestine point-of-view countries file, `ne_10m_admin_0_countries_pse`). Small regions carry their own tap target (`tx`, `ty`, the map's `tap_r`; `20270108000000_map_tap.sql`): a row in the corner for Jordan, hand-placed in the empty sea for the Arab world (`ARAB_TAPS` in the script). With 2+ approved maps the player chooses one (`maps` action).
- **Server:** `POST /api/map-quiz` (start, state, answer, next) → `lib/server/mapQuiz.ts`, on the solo machinery (`games` type `map_quiz`, `solo_commit`, `finishSoloGame`). The phone gets shapes in a shuffled order with no ids or names, plus only the name being asked.
- **UI:** `/play/map` (`components/mapQuiz/MapQuizGame.tsx`): each region is a focusable button ("منطقة N"); small regions also get a round target with a dashed line to the region (at least 40 px on a phone). The reveal colours the right region chair (and a wrong pick tomato) and labels it "هون", with text feedback.

**English content (Milestone 22).**
- **Language choice:** `lib/content/lang.ts` (pure, tested): `langsFor(locale)` (English fetches en + ar, Arabic only ar) and `preferLang(rows, locale, min)` (the English rows when there are at least `min` approved, otherwise Arabic). Arabic players never get English content.
- **Rooms** remember the language they were created in (`rooms.locale`, `20270109000000_content_lang.sql`; `POST /api/rooms` `{ game, locale }`, sent by `GroupGameCards`). Team trivia, charades (12+ words), Who among us? (prompts, traits), Do you know me? (8+), True or made up? (5+) and Who wrote it? (2+) prefer it. Solo: Name them all and the map quiz take `locale` on start (maps are bilingual: `title_en` / `name_en`, stored as `locale` in the game's progress).
- **Content:** English ids end in `-en` (`knowme-0001-en`; schemas and DB checks allow it). Every Arabic prompt, trait, Do-you-know-me question, fact, list and charades word has an English **draft** translation (AI-drafted, never shown until approved; facts and lists have no source yet, like the Arabic ones). `normalizeAnswer` also ignores a leading English "the".

**Screen sweep (Milestone 23).**
- `tests/e2e/screens.spec.ts` visits every page in Arabic and English on the phone and the 720p TV, and the lobby and first game screen of all seven room games (a host and 5 phones). It fails on console errors, sideways scrolling, a control with no accessible name, a tap target under 44 px (links in running text and map shapes excepted) and cut-off text narrower than 40 px. Keep it passing when adding screens (add new pages to `PAGES`).
- Player names that may be cut short use an inner `<span dir="auto" className="inline-block max-w-full truncate align-bottom">`, so a Latin name in the Arabic layout (or the reverse) is cut at its own end and stays next to the avatar.
- Lobby cards with buttons (team, remove) use two columns on the TV; three only without buttons.

**Reload and reconnect (Milestone 24).**
- `tests/e2e/resilience.spec.ts`: for all seven room games, the TV and a phone reload mid-phase and a phone closes its tab and reopens the link; each comes back to the same phase (`room-phase` marker: `data-kind`, `data-phase`, on the TV and phones) and follows the next move (charades and Mafia also get their private word / role back). A phone that goes offline is told at once (`self-conn`), the others see it disconnected, and when the network returns it reconnects and catches up within a second.
- `useRoomChannel` listens to the browser's `offline` / `online` events: offline shows the reconnecting banner at once; online restarts the realtime socket (skipping its back-off) and re-joins both channels, which re-fetches the room, the game and the player's secret.
- Others notice a dropped connection after about 60 s (the realtime server's heartbeat timeout). Leaving the app (page hidden) still shows at once, so this isn't a cheating gap; a faster client heartbeat would cost too many free-tier realtime messages.

**Groups (جماعات, Milestone 25).**
- **Rules:** `lib/game/groups.ts` (pure, tested): names 1–40 characters (text filter; flagged names are refused), at most 30 members, 20 groups per person (10 run by them), the next gathering 0–60 days ahead and entered and shown in Amman time (`ammanLocalToIso`, `isoToAmmanLocal`), and `nextGathering` (the soonest one still ahead, until 6 h after it starts).
- **Database** (`20270110000000_groups.sql`): `groups.invite_token` (32 hex, never readable by clients: column grants) and `next_gathering_at`. Clients now read groups and members only; every write goes through the server. `group_join(group, profile, max)` (service role, row lock, 'ok' / 'member' / 'full'). When the admin leaves or deletes their data, the longest-standing member takes over; the last one out removes the group (trigger).
- **Server:** `GET/POST /api/groups` → `lib/server/groups.ts` (actions `create`, `rename`, `schedule`, `remove_member`, `leave`, `delete`, `join` by invite token, `join_room` for someone seated at a group's night), `GET /api/groups/[id]` (members only: members, invite token, titles, nights), `GET /api/groups/invite/[token]` (name and size only). Members without a profile name go by their last seat name. Events `group_created`, `group_joined`, `gathering_scheduled`.
- **Rooms:** any member can make a room the group's night (host action `group`, refused with `not_member` otherwise); `RoomView.group` (not for visitors). Titles of that night are saved with the group (Who among us?). Phones see whose night it is and can join the group in one tap (`RoomGroupCard`); nobody is added without tapping.
- **UI:** home (`HomeGroups`: the next gathering card, up to 3 groups, "make a group"), `/groups` (make one, list), `/groups/[id]` (date, invite link with copy and share, members, the admin removes people, titles, leave, delete), `/groups/join/[token]`, and the TV lobby's group picker (`HostGroupPicker`, only for hosts in a group).

**Secret prompts before the gathering (Milestone 26).**
- Members answer the secret prompts ahead of the group's next night from the group page (`/groups/[id]/prompts`, the same `PromptFlow` with an `endpoint`). Family prompts only (the night's mood isn't known yet), in the page's language.
- `GET/POST /api/groups/[id]/prompts?locale=` → `GroupService.earlyPrompts` / `answerEarly` (members only, text filter, one answer or skip per prompt). Stored in `group_prompt_answers` (`20270111000000_group_prompts.sql`, no client access at all), deleted after 30 days by the nightly purge (`purge_expired_prompt_answers` covers both tables) or when the member leaves the group (trigger).
- On a group's night, `WhoGame.importEarly` moves the seated members' early answers into the room's `prompt_answers` (only prompts asked tonight, never overwriting a room answer) when "Who among us?" starts, and for a late joiner when their phone loads the prompts; the early rows are then deleted. The TV's progress counts them, so those players are already done.

**Group memories (ذاكرة الجماعة, Milestone 27).**
- After a group's night, `/night/[code]` shows each member their own secret answers from that room (`NightView.mySecrets`, `MySecrets`); they may keep any of them in the group's memories (`POST /api/rooms/[code]/night` `{ answerId, saved }`: only your own, not skipped, not flagged, and only while you're a member). That sets `prompt_answers.saved_by_group`, which the nightly purge spares. Nobody can keep someone else's answer.
- The group page lists the memories (prompt, answer, author, date) from the group's rooms, only for authors who are still members. Leaving the group takes your kept answers back out (trigger in `20270112000000_group_memories.sql`), so they return to the 30-day purge. Events `memory_saved`, `memory_removed`.

**Faster content review (Milestone 28).**
- The admin's content list has a language filter, a search (id, text, options, answer), checkboxes, "select all shown" and bulk approve / retire / back to draft (`POST /api/admin/content` with `ids`, up to 300).
- `bulkPlan()` in `lib/admin/content.ts` (pure, tested) decides which rows change: approving never touches a fact without a source (`NEEDS_SOURCE`: questions, bluff, lists, maps) or a banned trait. Those are skipped and counted in the message, never approved.

**Picture questions (Milestone 29, Phase 2 pulled forward).**
- Any trivia question may carry a picture; the categories flags, logos and maps (`IMAGE_CATEGORIES`) need one before approval. Approved pictures always carry their credit (`imageIssue()` in `lib/content/schemas.ts`, the Zod schema, and the DB check `questions_image_approved` in `20270113000000_question_images.sql`).
- **Only an admin attaches pictures**, in the content review (`QuestionImageAdmin`): `POST /api/admin/questions/[id]/image` (form: `file` JPG/PNG/WebP up to 8 MB, `credit`) resizes with sharp to fit 1200×900, stores WebP under a random name in the public `question-images` bucket (Supabase Storage, 1 MB cap, WebP only), and removes the old file. `DELETE` removes it and sends an approved picture question back to draft. CSV/JSON uploads and the seed never set images. Only pictures the owner has the rights to; no seed pictures exist.
- Solo (`QuestionView.image`) and team trivia (`TeamPublicView.question.image`) send `{ url, credit }` (`questionImageUrl()`); `components/trivia/QuestionImage.tsx` shows it in a fixed 4:3 frame with the credit under it (phone, TV and the team phone).
- Local Supabase and CI now start storage (`storage-api` is no longer excluded in `db:start`).

**Host guide (Milestone 30, the spec's "how to run a Sahra night").**
- `/host-guide` (`components/guide/HostGuide.tsx`, server-rendered, text in `messages` `hostGuide.*`): before the night, 7 steps (screen, joining, moods and 18+, playing and switching games in one room, connection badges, rejoining, closing the night), the seven room games in a line each, and the safety notes. Linked from the group games menu and the TV lobby (opens in a new tab).
- It prints on one A4 sheet in both languages (`print:` utilities: two columns, smaller text, no navigation or buttons; `PhoneShell` goes full width in print). `tests/e2e/host-guide.spec.ts` checks the page count of the printed PDF. Keep the guide true to the app when rules change.

**Feedback after the night (Milestone 31, for the pilot's go/no-go).**
- The night page (`/night/[code]`) asks "كيف كانت السهرة؟": three Kassa faces with text labels (`great` / `ok` / `meh`, `lib/game/feedback.ts`, pure, tested) and an optional comment (up to 280 characters, one line, text filter). `NightFeedback`; `NightView.myFeedback` restores it, and sending again updates it.
- `POST /api/rooms/[code]/feedback` (host or seated players only) upserts `night_feedback` (`20270114000000_night_feedback.sql`: one row per person per room, RLS on, no client access, removed with "delete my data"). Event `night_rated`.
- `/admin/pilot` (`GET /api/admin/pilot` → `feedback`) shows the count per face, the share of "great" (`summarizeFeedback`) and the latest 30 comments with the room code and day, never names; flagged comments are left out. The host guide's last step mentions it.

**Phone remote (جوال التحكم, Milestone 32).**
- The host can run the game flow from their own phone when the TV is across the room. The TV lobby's `HostRemoteCard` (`host-remote`) asks for a one-time pairing code (host action `remote_open` returns `remoteToken`, 32 hex) and shows it as a QR code to `/remote/[code]?t=…`. `remote_stop` unpairs.
- `POST /api/rooms/[code]/remote` `{ token }` → `RoomService.pairRemote`: the code is used up in one atomic UPDATE (a second scan gets `remote_invalid`), the phone's account becomes `rooms.remote_profile_id` (`20270115000000_room_remote.sql`; neither column is readable by clients; set to null when that account is deleted). A new pairing replaces the old phone. Event `remote_paired`.
- `RoomGameService.memberRole` treats the paired phone as `host` for game commands, so it can do exactly what the TV's host screen can. Mood, removing players, groups and ending the night stay host-only (`hostAction` still checks `host_profile_id`). `RoomView.remotePaired`; the paired phone's role is `remote`.
- `/remote/[code]` (`components/remote/RemoteScreen.tsx`) drops the code from the address after pairing, follows the game by polling `GET /game` every 1.5 s while visible, and shows only the buttons the TV would show (`remoteActions(kind, phase)` in `lib/game/remote.ts`, pure, tested): start, next (`advance`), start the turn (charades), back to the lobby. Test: `tests/e2e/remote.spec.ts`.

**Pilot export (Milestone 33).**
- `/admin/pilot` has three CSV downloads for the chosen dates (`pilot-export`; `export-days`, `export-rooms`, `export-feedback`): `GET /api/admin/pilot/export?kind=days|rooms|feedback&from&to&locale` (admins only; 400 for an unknown kind or bad dates). Column names follow the locale (`admin.*` messages); numbers stay in Western digits so spreadsheets can sum them.
- `lib/admin/csv.ts` (pure, tested): RFC 4180 quoting, CRLF, a UTF-8 BOM (Excel shows Arabic correctly), and text that starts like a formula (`= + - @`) gets a leading apostrophe, so a player's comment can never run in a spreadsheet.
- Feedback rows: Amman day, room code, rating label, comment (blank when flagged). No names or ids of people in any export. The dashboard and the export share `lib/server/pilot.ts` (`pilotRange`, `pilotMetrics`, `pilotFeedback`).

**Invite card (Milestone 34).**
- `/groups/[id]/card` (`components/groups/InviteCard.tsx`, linked from the group page's invite section as `group-card-link`): the group's name, the next gathering (or "date still being set"), a QR code to the invite link (`/groups/join/<token>`, `/en` prefix in English) and the link in text. Members only, because the link is the invite (it uses `GET /api/groups/[id]`).
- It prints on one A4 sheet (the button and header are `print:hidden`, the card is `print-color-adjust: exact`), or people take a photo and send it. `groups.spec` checks the name, date, link, QR and the PDF's page count.

**Add to calendar (Milestone 35).**
- The group page shows "أضفها للتقويم" (`group-calendar`) when a gathering is set: `GET /api/groups/[id]/calendar?locale=` (members only, 404 otherwise or with no date) returns `sahra-gathering.ics`.
- `lib/groups/ics.ts` (pure, tested): a 3-hour event in UTC with a reminder 2 hours before. The UID is group + start time, so adding it again updates the event. Text is escaped, and lines are folded at 75 bytes without splitting an Arabic letter.
- The event links to the group page, never to the invite token, because calendars get synced and shared.

**Who's coming? (Milestone 36).**
- **Rules:** `lib/game/rsvp.ts` (pure, tested): each member answers `going` / `maybe` / `no` (جاي / يمكن / مش جاي) for the next gathering, until it starts (`canRsvp`). An answer counts only for the gathering time it was given for (`currentAnswers`), so when the owner changes the time everyone answers again. Members who left don't count. `tallyRsvp` gives the counts plus those who haven't answered.
- **Database** (`20270116000000_gathering_rsvp.sql`): `gathering_rsvps` (one row per member per group, with `gathering_at`; RLS on, no client access). A trigger deletes it when the member leaves.
- **Server:** group action `rsvp` `{ id, answer }` (members only; `no_gathering` when there's none ahead). `GroupDetail.rsvp` holds the counts, `mine` and `open`, and each `GroupMember` has an `rsvp`. Event `gathering_rsvp`.
- **UI:** `components/groups/RsvpPicker.tsx` on the group page's next-gathering card: a radiogroup (`rsvp-going` / `rsvp-maybe` / `rsvp-no`, the selected one in sunflower with the thick border), counts with Arabic plural forms (`rsvp-counts`), and a labelled chip by each member (`RsvpChip`, never colour alone).
- **Home (Milestone 38):** `GroupSummary` also carries `rsvpGoing`, `myRsvp` and `rsvpOpen` (computed in `list()` with the same `currentAnswers`), so the home `NextGathering` card answers in one tap (`home-rsvp-going` / `-maybe` / `-no`; the card is already sunflower, so the chosen one is ink with cream text, the thick border and the text "(جوابك)") and shows how many are coming (`home-rsvp-count`). The title still links to the group page.
- **TV lobby (Milestone 39):** on a group's night (`rooms.group_id` set and the group's gathering is "tonight": `gatheringIsTonight`, from 12 h before to 6 h after the start), `HostExpected` (`host-expected`) lists the members who said `going` and aren't seated yet ("لسّا ما وصلوا", `expected-person` chips), then "كل اللي قالوا جايين وصلوا" once they're all in, with counts of arrivals and maybes (`expected-counts`; `stillExpected` in `lib/game/rsvp.ts`). `GET /api/rooms/[code]/expected` is host only (`ExpectedView` in `lib/rooms/api.ts`, null when it isn't tonight) and is re-fetched when the seats or the group change.

**Group leaderboard (ترتيب الجماعة, Milestone 37).**
- **Rules:** `lib/game/groupBoard.ts` (pure, tested): current members ranked by the points they scored in finished games on the group's nights (`scores` of `games` in rooms with the group's `group_id`), then by titles won on those nights, then games played. A full tie shares a rank. Members with no games and no titles are listed last, unranked. Titles never add points. People who left the group aren't shown.
- **Server:** `GroupService.board()` → `GroupDetail.board` (`BoardEntry`: profile id, points, games, titles, rank; names and colours come from `membersList`). No new table.
- **UI:** `components/groups/GroupBoard.tsx` on the group page, before the titles (`group-board`, rows `board-{name}` with `data-rank`; first place on sunflower with the thick border). With nobody ranked it says so (`group-board-empty`). Arabic counts use plural forms ("لعبتين", "٣ ألقاب").

**Trivia stats (إحصائياتك, Milestone 40).**
- `lib/game/triviaStats.ts` (pure, tested): from a player's answered questions (solo and team trivia, the `answers` rows), the total, accuracy (whole percent), average whole seconds left on right answers, per-category counts and rates, and the strongest and weakest category (a category needs `MIN_FOR_RANK` = 5 answers to be named; no "weakest" when it would equal the strongest).
- `GET /api/me/stats` reads the latest 2,000 answers with the service role, joined to the question's category only (never text or answers).
- UI: `components/profile/TriviaStatsCard.tsx` on the profile, before the badges (`trivia-stats`; tiles `stats-answered` / `stats-rate` / `stats-speed`, `stats-strongest`, `stats-weakest`, `stats-categories` bars with the numbers as text, `stats-empty` with a link to play). The tiles keep their size with "…" while loading.
- **Practise it (Milestone 41):** the weakest-category card has "تمرّن عليها" (`stats-practice`), a link to `/play/trivia?cat=<category>`. The page validates `cat` with the `category` Zod enum (anything else is ignored) and passes it to `TriviaSetup` as `preset`: only that category starts picked (if it has approved questions), the other chips add to it (`setup-categories`).

**Pilot readiness (جاهزين للتجربة؟, Milestone 42).**
- `lib/admin/readiness.ts` (pure, tested): `READINESS` lists, per game, the content type, `min` (what the game needs to start or play a full round: trivia 5, charades 12, traits 3, prompts 2, Do you know me? 3, True or made up? 5, lists 1, maps 1) and `good` (my default target for 30 nights; the owner may change it). Kassa's lines are optional (built-in copy). `readiness(counts)` gives each row's state (`ready` / `can_start` / `blocked`), what's missing and the drafts waiting, plus how many games are blocked. Mafia needs no content and isn't listed.
- `GET /api/admin/readiness` (admins only) counts approved and draft **Arabic** rows per table (banned traits never count).
- UI: `components/admin/ContentReadiness.tsx` at the top of the content review (`readiness`, `readiness-verdict`, rows `ready-<key>` with `data-state` and the state in words). Tapping a row opens that type's drafts; it refreshes after every review action.

**Questions in Excel (Milestone 43).**
- `lib/admin/xlsx.ts` (server only, no library): `unzip` / `zip` (Node's zlib, CRC-32), `readXlsx` (every sheet's cell text: shared strings, inline strings, a formula's saved value) and `writeXlsx` (text and number cells, bold header, frozen header row, column widths). `sheetRecords(sheets, mustHave)` finds the first sheet with those headers.
- `lib/admin/questionSheet.ts` (pure, tested): the column layout (`QUESTION_HEADERS`: ID, Language, Category as "جغرافيا / Geography", Difficulty, Question, Choice A–D, Correct (letter), Correct answer (read only), Source URL, Status, Explanation, Country tags), `questionsToSheet`, and `sheetToCsvRow` (category from a code or either name; the letter decides the answer), which feeds the same `csvRowToContent` + Zod checks as CSV.
- `GET /api/admin/questions/sheet` (admins only) downloads every question (all statuses and languages). Upload: `format: "xlsx"` (questions only, the file as base64). The upload tab has the download link (`questions-xlsx`) and takes `.xlsx` files (`upload-file`).
- **All content in one workbook (Milestone 44):** `lib/admin/contentSheets.ts` (`SHEETS`, pure, round-trip tested on every seed file) gives each uploadable type a sheet name, headers, `toRows` and `fromRecords`: Trivia questions, Charades words, Who among us traits (banned traits are never exported), Secret prompts, Do you know me (Choice A–D), True or made up (Kassa's fake 1–3), Name them all (one row per item, aliases split by "|"). `GET /api/admin/content/sheet` downloads them all (`content-xlsx`; `lib/server/contentWorkbook.ts`). An Excel upload imports every sheet it recognises (`sheetByName`: name + required headers), whatever kind is chosen, and returns `sheets` (imported / errors per sheet; `upload-sheet-<kind>`). Uploads never change a banned trait (the row is reported).
- `csvRowToContent` now turns an empty `answer_index` into NaN, so a missing or bad answer fails validation instead of silently becoming choice 1.

**Spec rules (Milestones 4–6 build on these):**
- One Supabase Realtime channel per room, `room:{code}`. Presence holds the player list and broadcast carries game messages. Codes are 4 random digits, unique among non-ended rooms (partial unique index). Rooms expire after 6 hours of inactivity.
- **The host screen is the authority.** It runs the reducer state machine and broadcasts the full public state after every change. Phones send intents only (`answer`, `vote`, `skip`, `got_it`, `steal`, `ready`), and the host ignores invalid or late ones.
- Private data (the charades word, Mafia roles) goes only to that player and never into public state.
- The host persists results through an API route after every question or turn, and persists `game_state`, so a refresh doesn't lose anything. Phones rejoin by device id (localStorage) plus name.
- State machines (typed reducers in `lib/game/`):
  - Trivia: `lobby → question → reveal → scoreboard → … → final`
  - Charades: `lobby → turn_ready → turn_active → turn_summary → … → final`
  - Who among us: `lobby → prompts_collect → vote_open → reveal → … → final`

## Scoring rules (`lib/game/scoring.ts`, pure functions, fully unit-tested)

**Trivia (solo and team)**
- Base points: easy 100, medium 200, hard 300, legend 500. The timer is 15 s; `timeLeft` is the whole seconds remaining (0–15).
- `speedBonus = round(base * 0.5 * timeLeft / 15)`
- `streakBefore` = the number of consecutive correct answers immediately before this question.
- `streakBonus = round((base + speedBonus) * min(streakBefore, 5) * 0.1)`
- `points = (base + speedBonus + streakBonus) * (doubleActive ? 2 : 1)`
- A wrong answer or a timeout scores 0 (never negative) and resets the streak.
- Jokers: 50:50 (hides 2 wrong options) and ×2 (doubles this question). Each is usable once per game. ×2 must be activated before answering and is used up even on a wrong answer.
- Difficulty filter: easy → [easy, medium]; mixed → all four; hard → [medium, hard, legend]. Pick from the selected categories first, then fill from other categories at the allowed difficulties and tell the player. Avoid repeating a question to the same player within 30 days.
- Round length: classic 5, daily 1, sudden death until the first wrong answer (maximum 50).
- **Highest possible score** (setup screen): the sum over planned questions i (0-indexed) of `round(base_i * 1.5 * (1 + min(i,5) * 0.1))`. It ignores ×2.
- **Team trivia**: each player scores individually. Team score per question = the average of its members' points, rounded.
- **Anti-cheat**: the client sends the answer index and `answeredAt`. The server recomputes the score from the stored question start time and caps `timeLeft` from server timestamps. Leaderboards use only server-computed scores.

**Charades**: 60 s turns, 3 rounds per team, 2 teams. A guessed word scores 100/200/300 by difficulty 1/2/3. Each turn allows 3 skips, and a skip scores 0. **Steal**: the other team claims a skipped word in one guess for half points (the host taps "سرقة").

**Who among us?**: each player votes for one other player (no self-votes). Voters for the top-voted player get +100. On a tie, voters for any tied player get +100. The top-voted player gets the round's title (saved to group history, worth no points).

**XP**: `xp = floor(points / 10)`, stored per player per game and as a running total.

**MVP badges** (end of game): `perfect_round` (all correct, round of 5 or more), `streak_3` / `streak_5` / `streak_10`, `golden_mind` (1,500+ points in one classic round), `first_round` (first game ever).

## Data and privacy

- The tables are in `supabase/migrations/20261112000000_init.sql`. Additions beyond the spec: `profiles.is_admin`, `traits`, `difficulty_changes` (log), `rooms.roast_confirmed_at` / `last_active_at`, `room_players.name_flagged`, and `prompt_answers.flagged` / `saved_by_group`.
- Nightly job (`pg_cron`, 00:15 UTC): `public.nightly_maintenance()` deletes expired `prompt_answers` (unless saved by the group), recalibrates difficulty (approved questions with at least 50 answers: above 85% correct moves one level easier, below 25% one level harder; each change is logged and the counters reset), and ends expired rooms.
- "Delete my data" = delete the `auth.users` row (service role). It cascades to the profile, answers, scores, seats, prompt answers and votes. Analytics events keep their row but lose the person link.
- Consent (`room_players.consent_at`) is required at first join. Any player can veto the reveal of their own answer. Questions get a one-tap report, which hides the question for that player.
- Analytics events (spec section 10) go to the `events` table only. No paid analytics.
