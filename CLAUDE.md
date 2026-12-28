# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Gabor App is a Nuxt 4 / Vue 3 visual-perception training app. Users identify the orientation of a Gabor patch (a sinusoidal grating in a Gaussian envelope) among grid distractors; difficulty scales adaptively with player level. It ships as a web app and, via Capacitor, an iOS app, with Supabase for auth/persistence and LocalStorage as an offline fallback.

## Commands

```bash
npm run dev         # start dev server
npm run generate     # static build for iOS/Capacitor sync
npm run build        # SSR/production build
npm run preview      # preview a production build
npm run test:e2e     # Playwright e2e tests
npm run test:e2e:ui  # Playwright e2e tests, UI mode
```

iOS workflow after native-relevant changes: `npm run generate && npx cap sync ios && npx cap open ios`, then run from Xcode.

Do **not** run `npm install`, `npm run build`, `npm run test`, or `git push` unless the user explicitly asks — these are disallowed by default in this repo.

E2E tests live in `e2e/` (`playwright.config.ts`; Chromium at 1280×800 and 375×667). `npm run test:e2e` starts the dev server itself, or reuses one already on port 3000. `e2e/training-flow.spec.ts` plays a full game unauthenticated by always clicking the first cell (every question takes one answer, right or wrong), then checks the results page and the saved LocalStorage stats. It does not cover login or Supabase sync.

## Architecture

### Rendering: two deliberately separate systems

- **`app/components/GaborCanvas.vue`** — the core training stimulus. Must use native Canvas `ImageData`/`putImageData` pixel operations (`getContext('2d', { willReadFrequently: true })`, building `ImageData` directly, avoiding readback). This is a hard constraint carried over from a past performance rewrite — do not replace it with p5.js or anything that reintroduces canvas readback warnings or drops below 60 FPS.
- **`app/components/AuthFlowField.vue` / `TidalWaves.vue` / `TimeSphere.vue`** — decorative generative-art backgrounds using p5.js (Perlin noise, flowing/organic shapes). p5.js is for decoration only, never for the core Gabor patch rendering.

### Game/difficulty engine (`app/composables/useGameState.ts`)

Singleton reactive state (`gameState: START|PLAYING|REST|RESULTS`, `session`). Difficulty parameters are computed from the **ability difficulty level** (1–100, `session.difficultyLevel`), which is separate from the XP level:
- `contrast = max(0.25, 0.97^(level-1))`
- `angleOffset = max(2, 30 * 0.97^(level-1))` degrees
- `cyclesPerMm = 0.38 + level*0.005`
- grid size steps up at levels 8, 20, 45 (3×4 → 4×5 → 5×6 → 6×8)

The ability difficulty is driven by an in-session 2-down-1-up staircase (2 correct in a row → +2, 1 wrong → −2) and carried across sessions in `stats.difficultyLevel`, synced to Supabase as `game_stats.difficulty_level` (see Persistence); with no stored value it starts from the XP level. Grid size is fixed within a stage and decided at stage start from the current difficulty; both stages share the same staircase (there is no stage 2 bonus).

Scoring: 100 base + speed bonus `max(0, 400 - responseTime/10)` per correct answer. This difficulty curve and scoring formula are intentional design choices — preserve them unless a change is explicitly requested.

### Persistence (`app/composables/useGamePersistence.ts`)

Singleton reactive `stats`, LocalStorage-first: every change is written to `localStorage` (key `gabor_game_stats`) right away, and Supabase is a best-effort cloud sync when a user is authenticated (failures are logged, not thrown). Saving a game never waits for the network: `recordSession()` and `saveStats()` write to the device synchronously and sync in the background, so do not `await` them before navigating (a stalled connection used to leave a blank page and lose the game).

- **Two user ids** — `verifiedUserId` (JWT claims from `useSupabaseUser()`) is null whenever the session cannot be verified, e.g. launched offline. It alone decides whether the cloud may be read or written; without a valid session Supabase answers as an anonymous user, which looks like an account with no data. `localUserId()` falls back to the session cookie (`app/utils/session.ts`) and only decides whose data is on the device. Using the verified id for that turns an offline game into guest data, which is wiped on the next online launch.
- **Aggregate stats (`game_stats`)** — `saveStats()` calls the `increment_stats` RPC with only the deltas since the last successful sync (XP, minutes, sessions; persisted under `gabor_pending_stats_delta`). The server adds the deltas, keeps the larger high score / longest streak, and merges achievements per day, so two devices no longer overwrite each other. The returned row is merged with the local best, plus any delta still unsent. Saves run one at a time (`saveInFlight`), since overlapping ones would send the same delta twice.
- **Each batch has an id (`p_sync_id`)** — adding is not repeatable, and `@nuxtjs/supabase` sends a failing request up to three times. The server remembers the last 50 ids per user (`game_stats.applied_sync_ids`) and returns the row unchanged for a repeated one. The client keeps the last batch under `gabor_unconfirmed_stats_sync` until its answer arrives, resends it **unchanged** under the same id before anything newer, and settles it before reading the cloud totals, which may already include it.
- **`increment_stats` versions** — the current definition is `supabase/migrations/20261225000000_increment_stats_sync_id.sql`; it replaces the ones in `20261007000000` and `20261012000000`. Do not re-run those older files: that adds a second overload and makes calls ambiguous. If the deployed function is older (`PGRST202`), `callIncrementStats()` retries without `p_sync_id`, then without the difficulty parameters, and finally `upsertFullRow()` is used.
- **Ability difficulty (`difficulty_level` / `difficulty_updated_at`)** — it moves both ways, so it is not added or max()-ed: the most recently set value wins, compared by `difficultyUpdatedAt` on both the client (`applyCloudRow`) and the server (`increment_stats`). The exception is a device that has not read the cloud yet (below).
- **Never sync before the cloud row has been read** (`cloudLoaded`), otherwise blank local stats could be pushed over existing cloud data. The one exception is resending an unconfirmed batch, which is a complete snapshot taken after an earlier read. If reading fails, the next `loadStats()` tries again in the background.
- **The cloud never blocks a page for long** — `loadStats()` waits at most 3 seconds (`CLOUD_WAIT_MS`), counted from when the local data was loaded, then goes on with the local data while the read continues in the background. Requests to `game_stats`, `game_sessions` and `increment_stats` (all but the `upsertFullRow()` fallback) are aborted after 10 seconds (`requestTimeout()`), because a stalled one never fails by itself and would block every later sync. Do not use `AbortSignal.timeout()`; it needs iOS 16 and the app supports iOS 15.
- **A device that has not read the account's cloud row yet** (new device, reinstalled app, switched account) is marked with `gabor_cloud_stats_unread`. Its local difficulty only starts from 1, so the first read always takes the cloud's `difficulty_level`, and if that read arrives during a game, the game's result does not change the difficulty (`skipGameDifficulty`).
- **Sessions (`game_sessions`)** — each row gets a client-generated `id` and `created_at` and is queued under `gabor_pending_sessions` before it is uploaded, then removed once the upload succeeds. The queue is flushed (newest first) after each game and when syncing from the cloud; a duplicate-key error (`23505`) counts as success, so retries never create duplicates.
- **Signing out clears this device**, so `settings.vue` first calls `syncPendingStats()` and checks the `error` returned by `signOut()` (it does not throw when offline). If either fails, keep the local data and show a message. `resetStats()` bumps `statsGeneration`, so a response that arrives after signing out is dropped.
- **Date keys** (`achievements`, `lastPlayedDate`) are local-timezone `YYYY-MM-DD` from `localDateKey()` in `app/utils/date.ts`. Do not use `toISOString()` for them — that is the UTC date.
- `consecutiveDays` / `game_stats.consecutive_days` stores the **longest streak ever**, not the current one (`currentStreak`). When the local streak is newer than the cloud's but reaches back to it, `joinStreaks()` counts them as one.

Derived values (`currentLevel`, `levelProgress`, `rankName`, `longestStreak`) are computed from `totalXP`: `currentLevel = floor(sqrt(totalXP/100)) + 1`. Supabase table types live in `app/types/database.types.ts`.

### iOS OAuth deep-link flow (`app/pages/login.vue`)

Non-obvious and fragile — preserve unless explicitly changing it:
- Uses **implicit flow** (`flowType: 'implicit'`), not PKCE, to avoid losing `code_verifier` in the iOS simulator webview.
- Redirect URL is `gaborapp://login-callback` on native, `${origin}/prepare` on web.
- On callback, calls `setSession` (the Supabase module stores the session in cookies itself; do not write the `sb-<project-ref>-auth-token` cookie by hand — a hand-written one shadows the full session), then navigates with `router.push('/prepare')`. The callback URL carries tokens, so never log it. Do not go back to a hard `window.location.href` redirect: it restarts the webview at the index page, so the welcome animation plays again after login.
- `capacitor.config.json` must keep `plugins.CapacitorCookies.enabled: true`. Without it `document.cookie` writes are silently dropped on `capacitor://localhost`, so the Supabase session (stored in cookies) is never saved and the app returns to the login page after the hard redirect.
- The native app uses the UIScene life cycle (`SceneDelegate` in `ios/App/App/AppDelegate.swift`, scene manifest in `Info.plist`); the iOS 27 SDK refuses to launch without it. `SceneDelegate` forwards URL opens to Capacitor's `ApplicationDelegateProxy` — that is what delivers `gaborapp://login-callback` to the `appUrlOpen` listener, so keep it when regenerating the native project.
- Prefer a physical device when testing login.

### Layout / navigation (`app/layouts/default.vue`)

Single default layout wraps all pages: flat `bg-surface` background, `NavigationRail` (desktop, left sidebar) / `NavigationBar` (mobile, bottom), both driven by route name allow-lists (`prepare`, `records`, `profile`, `tutorial`, plus `settings` on desktop). Status-bar top padding is applied to every route except `index`, `login`, `prepare`. When adding a new page that should appear in navigation or need status-bar spacing, update these allow-lists in `default.vue`.

### Directory layout

- `app/pages/` — file-based routes; `task/game-grid.vue` is the main training flow.
- `app/components/` — UI, navigation, charts, buttons, canvas/visual components.
- `app/composables/` — shared state: game state, persistence, app settings, audio, Gabor appearance (ink color / gamma).
- `app/utils/` — small pure helpers (e.g. `date.ts` for local date keys).
- `app/types/` — shared types: Supabase tables (`database.types.ts`), `GaborParams` (`gabor.ts`).
- `supabase/migrations/` — SQL applied by hand in the Supabase SQL Editor (there is no CLI migration flow).
- `public/shape/` — static SVG achievement/badge shapes (keep new badge assets here, not `app/assets`).
- `ios/` — Capacitor iOS project (tracked; build output is ignored via `ios/.gitignore`).
- `.nuxt/`, `.output/`, `node_modules/` — generated/dependency, do not edit.

## Design system

Material Design 3 tokens, defined in `app/assets/css/main.css`. Key constraints (see `DESIGN.md` for full spec):
- Colors: surface `#F9F9FF`, on-surface `#181C23`, primary `#005BAF`, secondary `#3F5F8F`, tertiary `#8A31AE`, error `#BA1A1A`. Do not add new color tokens ad hoc — reuse existing ones.
- 8px spacing grid; prefer Tailwind scale utilities (e.g. `gap-2.5`) over arbitrary values.
- Rounded corners: `rounded-3xl` for large containers, `rounded-2xl` for cards, `rounded-full` for buttons.
- Text color should use `text-on-surface` / `text-on-surface-variant` without added opacity, to keep WCAG contrast.
- Keep UI minimal — avoid unnecessary nested cards; prefer plain text/heading blocks over cards where the existing pages do (e.g. profile).
- Animation via GSAP: entrance `duration 0.8, power2.out`; exit `duration 0.5, power2.inOut`; button press `scale: 0.95`.
- Max content width `440px` centered on desktop-narrow contexts; desktop nav rail is `288px` wide (`lg:pl-[288px]` offset applied conditionally in `default.vue`).

## Coding conventions

- Vue SFCs with `<script setup lang="ts">`, Composition API only.
- Components: PascalCase. Composables: `use` prefix. Pages: Nuxt file-based routing conventions.
- Secrets live in `.env` (`SUPABASE_URL`, `SUPABASE_KEY`); never commit real credentials.
- Commit messages use a `feat:` / `fix:` / `refactor:` / `style:` / `docs:` / `chore:` prefix, e.g. `fix: prevent progress bar reset during animation`.
- After finishing a change, stop and report which files were modified.

## Verifying changes

The only automated test is the e2e main-flow spec (`npm run test:e2e`, about 1.5 minutes); run it after changes to the training flow, results page, or persistence. Type checking is available via `npx nuxi typecheck` (vue-tsc); it still reports a handful of older errors in a few components, so compare against that baseline and do not add new ones. For UI changes, check desktop and mobile layouts, dark mode, navigation, and affected states manually. For game/scoring changes, verify feedback, progress, scoring, and persistence (both LocalStorage and, if testable, Supabase sync) manually.
