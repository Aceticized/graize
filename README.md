# Graize

Graize is a kid-friendly classroom community, study toolkit, and AI-agent studio: build teams of **real DeepSeek V4.1 Flash agents** with a Scratch-like block studio (manual blocks, C-blocks, pill reporters, and a DeepSeek AI step), talk with them in a project group chat, publish them on your profile, join classes with a short code, privately message classmates, plan work on a calendar, stay on time with timers, a stopwatch, and alarms, and write notes using easy formatting buttons. The whole interface uses bright colors, rounded Fredoka/Nunito type, big tap targets, simple wording, and Pip the learning star.

Built with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS v4**, and **Supabase**. Graize runs in two modes:

- **Local mode (default)** — zero setup. An embedded Postgres database (PGlite) runs inside the Next.js server, applies the same SQL migrations and row-level security as Supabase, and stores everything in `.data/` on your computer. No Docker, no Supabase account, no `.env` file.
- **Supabase mode** — the Supabase integration (Auth, Postgres, Storage, Realtime) stays intact and is selected automatically when Supabase env keys are configured.

## Quick start (local mode)

Requirements: Node.js 20.9 or newer and npm.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and create an account. That's it — the database initializes on the first request, runs every file in `supabase/migrations/` in order, and persists data between restarts. Manual harness blocks work right away; to let the **AI step** think, open any project and click **AI key** (or the **Add DeepSeek key** banner) to paste a DeepSeek API key from [platform.deepseek.com/api_keys](https://platform.deepseek.com/api_keys).

What happens in local mode:

- **Database:** PGlite (Postgres compiled to WebAssembly) stores its data in `.data/pglite/`. All tables, triggers, SQL functions, grants, and RLS policies come from the real Supabase migrations in `supabase/migrations/`.
- **Auth:** local accounts are stored in the embedded `auth.users` table with scrypt-hashed passwords. Sessions use a random, hashed, HTTP-only cookie (`graize_local_session`). Usernames still map to `<username>@users.graize.app`.
- **Avatars:** uploaded through a Server Action, written to `.data/uploads/avatars/<user-id>/`, and served from `/api/avatars/<user-id>/<file>`.
- **Private messages & project group chats:** there is no Realtime server embedded, so local mode polls for new direct messages and project-chat messages every ~1.2 seconds. They still go through the same RLS-checked tables; hosted Supabase mode keeps using Supabase Realtime.
- **Calendar, clocks, and notes:** stored in the embedded Postgres database like every other table. Countdown timers, alarms, and stopwatches are server-backed rows; the background scheduler records finished-timer and alarm-ring alerts durably and rings them in the Time page (sound + dismiss overlay) even if the tab was closed when they happened.
- **AI agents & server scheduler:** you can paste a DeepSeek API key into the project studio (it is stored privately in the database, never sent back to the browser), or set `DEEPSEEK_API_KEY` in `.env.local` as a server-side fallback. Agents call the real DeepSeek API at `https://api.deepseek.com` using the `deepseek-flash` model. `DEEPSEEK_API_BASE` can point the client at a compatible/mock endpoint for testing, and `DEEPSEEK_MODEL` overrides the model id if needed. The Node server runs a background scheduler (`src/instrumentation.ts` -> `src/lib/projects/server-scheduler.ts`) that checks triggers, timers, alarms, and Calendar items continuously — no browser tab is required while the server is running (tune with `GRAIZE_SCHEDULER_INTERVAL_MS`, default 2000 ms).
- **Security:** every local query runs as the Postgres `authenticated` role with `auth.uid()` set to the signed-in user, so the migrations' RLS rules are actually enforced, not bypassed.

Useful local commands:

```bash
npm run local:reset   # explicit manual reset: stop the dev server first; deletes .data/
```

> **Your local database is persistent.** Restarting/updating the app, applying migrations, and running the server never wipe `.data/`. Only run `npm run local:reset` yourself when you truly want a fresh database. For isolated testing, point `GRAIZE_LOCAL_DATA_DIR` at a temporary directory instead of deleting `.data/`.

You can optionally set `DATA_BACKEND=local` in `.env.local` to force local mode even if Supabase keys are present, and `GRAIZE_LOCAL_DATA_DIR` to move the `.data/` directory. Migration `20261231000000_server_scheduler.sql` upgrades existing databases in place without removing accounts or projects.

> Local mode is an embedded, single-process development backend, not the full Supabase stack (there is no Studio, GoTrue, PostgREST, or Realtime service). Use Supabase mode for hosted deployments or when you want the full Supabase services.

## What's included

- **Kid-friendly design** — bright sky/yellow/coral/mint/purple palette, chunky rounded buttons and cards, large readable type, Pip the star mascot, friendly helper text, and simpler labels everywhere ("Classes", "My to-dos", "List" view, "My plan").
- **Tools-first home screen** — the home page is just a short greeting and four oversized tool cards (Projects, Calendar, Time, Notes), with one slim strip linking to classes and messages. No join form, class list, profile card, or extra boxes competing for attention.
- **One or two panels per page** — Classes shows your class list plus one "Add a class" panel with a Join / Make toggle; a class page is the roster with the code and copy button in its header; a private chat page is just the chat; the Time clock tab is one big clock panel with the next alarm folded into it; profile stats sit inside the profile card; the project studio is one office panel plus one block-studio panel; the former Tools hub now redirects home.
- **DeepSeek AI agent projects** — every project holds up to **six agents** (the "sprites"), each with its own mascot and a Scratch-like block recipe in a full-screen grey editor workspace (top bar with Return / File / Edit menus, draggable/snappable blocks, layout-aware hats, loose non-running blocks, resizable agent-canvas and block-palette panels, and no app sidebar):
  - **Editor menus:** **File** has Save changes, Duplicate project, Open another project (list of your projects), and an Export placeholder (planned); **Edit → API keys & settings** manages both the DeepSeek key and the CurioSearch (Tavily) key.
  - **Start when [trigger]:** free-typed natural-language triggers — any number per agent (up to 6). DeepSeek parses each one into a real event definition, with a kid-friendly “AI understands:” preview. It recognises clock times (“the clock strikes midnight”), existing daily alarms (“my 7:30 AM alarm goes off”), countdown timers (“a 2-minute alarm goes off”), private DMs from a person matching a name/first-letter/content filter (“a person whose name starts with A messages me”), project-chat messages, Calendar event starts, and to-dos coming due — plus manual “I press Run”.
  - **Add tools from [Calendar] [Messages] [Notes] [Clock] [CurioSearch]:** tools are conceptually initialized before the trigger runs; this block just switches each API on or off for the **AI step**. The project group chat and `finish_task` are always available. Disabled tools are hidden from the model and refused if requested; no Add tools block means all five tools are enabled.
  - **CurioSearch research tool:** a fifth API tool named **CurioSearch** (Tavily in disguise) exposes `curio_search` to DeepSeek so agents can research the web and return a short answer plus real source results (titles, URLs, snippets). Add a Tavily API key in **Edit → API keys & settings** (or set `TAVILY_API_KEY` / `CURIOSEARCH_API_KEY` on the server); keys are verified with a tiny real search and stored owner-only in `user_curio_settings` with only the last four characters shown again. `CURIOSEARCH_API_BASE` / `TAVILY_API_BASE` can point at a mock for tests.
  - **Hybrid harness + AI:** stack manual blocks under Start when — **Message my project chat**, send a **private DM** to a classmate, **Wait**, Calendar/Notes/Clock actions, **Finish up and reach my goal**, and control blocks **If / Repeat / Repeat until / Forever** — and they run deterministically without any LLM or tool calling. **If** and **Repeat until** checks are written in plain English (e.g. “I have unfinished to-dos”, “I have more than 2 notes”) instead of dropdowns; DeepSeek parses them semantically on Save and stores the structured meaning + “AI understands:” preview inside the block. Put **Let DeepSeek work on my goal** wherever the AI should take over; if you don't add one, the AI step runs automatically after the manual blocks finish. **Finish up and reach my goal** ends the harness early and skips AI. The AI step always sees real project-chat messages posted before it, so a deterministic “hey, I'm starting now!” message guides and records the run. The old Say block stays removed — agents speak through real messages.
  - **Scratch-like block canvas:** hats (Start when / Stop when) are just top caps, not wrappers swallowing their function; blocks stack underneath. The block palette supports tap-to-add and true pointer drag-and-drop; all blocks can be dragged between stacks, reordered by dropping above/below another block, or left unattached as **loose blocks** anywhere in the grey working space (loose blocks stay put but don't run). While dragging, a blue outlined snap preview shows where the block will land behind a forward ghost of the dragged block, which wiggles when it is about to snap.
  - **Stop when [goal]:** one natural-language goal per agent. At the AI step DeepSeek keeps calling tools in a loop — **think → call tools → read observations → repeat** — until it judges the goal done, then calls `finish_task` with a result.
  - **Real LLM tools:** Calendar (list/create events & to-dos, complete/delete), Notes (list/read/create/update/append/delete real Markdown notes), Clock (get time, set/list/delete alarms, start/list/cancel saved countdown timers, start/stop/reset/read saved stopwatches), Messages (list classmates/conversations, read a DM thread, send a real private DM), plus project-chat read/send and finish.
  - **Project group chat:** each project has a private group chat named after the project containing the owner and every agent. It appears in **Messages** under **Project group chats**; agent messages come from the agent's name in the owner's project, and agents can read what the owner and other agents wrote. This is the agent's voice — there is no Say block.
  - **Server-side triggers:** the Next.js server process runs a background scheduler continuously while it is on, even with every Graize tab closed. It checks real DMs, project-chat messages, saved timers, Calendar starts/due times, alarms, and local clock time against each owner's saved timezone. A successful trigger wakes the matching Start when harness, stores the run, and posts its project-chat updates. The signed-in shell only remembers the browser timezone and polls completed runs for toasts (falling back to an in-tab check if the server scheduler is unavailable); the studio also has **Check triggers now** for an immediate check.
  - **Tiny toon office:** an isometric top-down office with one animated mascot per agent. Pressing **Run project** wakes every Start when harness for every agent (manual blocks run first; tools from all its Start when blocks are combined for the AI step), and the office log, speech bubbles, and highlighted blocks play back the deterministic steps, AI thinking/tool calls, observations, and finish trace. The latest runs are stored and visible after reload. Purely manual harnesses work even without a DeepSeek key.
  - **API key:** paste a DeepSeek key from the studio (**AI key**). It is verified with DeepSeek, stored privately on your account (`user_ai_settings`, owner-only RLS), and only its last four characters are ever shown again. A `DEEPSEEK_API_KEY` environment variable works as a server-wide fallback.
  - **Publishing:** press **Publish** to show a project in the **Published projects** panel on your profile; classmates get a read-only showcase of the office, triggers including their AI-understood meaning, manual harness steps, enabled tools, and goals. Drafts stay private to their owner.
- **Accounts** — sign up and log in with a name, username, and password, with plain-language hints and a secret-password tip.
- **Profiles** — view your own profile and classmates' profiles; edit your name and "About me"; choose, change, or remove a photo; see **My projects** (with Published / Draft badges) on your own profile and **Published projects** on classmates' profiles.
- **Classes** — create a class (you get a six-letter code), join with a code, view the class friends list, copy the code, and leave as a member or delete as the owner.
- **Private chats & project chats** — tap **Chat** next to a classmate to start a private one-to-one conversation. Chats are only readable by the two participants, require a shared class when starting, and stay in your inbox even if classes change later. Each project also has a private group chat (owner + its agents) under **Project group chats**; agents and the owner can exchange messages there, while DMs to specific classmates go through the separate Messages tools.
- **Calendar** — add events (timed, optional finish time, or all-day) and to-dos with a finish time. Switch between Month, Week, and **List** (default on mobile) views, edit or delete items, and tick to-dos off in the **My to-dos** panel. Events and to-dos use bright color labels: Yellow, Coral, Blue, Purple, and Green.
- **Time** — a live local clock, a countdown timer with quick picks and custom minutes/seconds, a saved **Stopwatch** tab (start, pause, reset, multiple named stopwatches), and daily alarms. Starting a timer saves a shared server-side countdown timer (shown in **Timers from you & your agents**) so timer-based agent triggers and the agent Clock tools use real, persistent timers even after tabs close. The server scheduler records finished-timer and alarm-ring notifications; opening Time later still shows the ringing overlay with a **Stop!** button and beep when audio is available.
- **Notes** — private Markdown documents with a kid-friendly **formatting toolbar**: Bold, Italic, Heading, List, Numbers, Checklist, Quote, and Code all insert the Markdown for you. Switch between **Write** and **Preview**; highlighting text and pressing a button wraps or prefixes it, pressing Enter after bold/italic/code steps outside the closing marker, and Ctrl/⌘+S saves.
- **Simplified navigation** — the desktop sidebar groups **My tools** (Home, Projects, Calendar, Time, Notes) above **My school** (Classes, Messages); the mobile bottom navigation has just Home, Classes, Messages, and Profile, with Home staying highlighted while you use the tools and projects.
- **Friendly states** — Pip appears on empty/error/not-found screens with helpful, blame-free messages and big buttons back to safety.

## Using Supabase instead

Supabase mode is used automatically when `NEXT_PUBLIC_SUPABASE_URL` and a publishable (or legacy anon) key are present, or when `DATA_BACKEND=supabase` is set.

### 1. Configure environment variables

Copy the example file and uncomment the Supabase lines:

```bash
# macOS / Linux
cp .env.example .env.local

# Windows PowerShell
Copy-Item .env.example .env.local
```

```dotenv
DATA_BACKEND=supabase
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

The legacy anon key is also accepted as `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Never put a `service_role` or secret key in this file; the app never needs one.

### 2. Run the database migrations

Run **every** SQL file in [`supabase/migrations/`](supabase/migrations) in filename order. The migrations create accounts/profiles/classrooms, replace the old group chat with private DMs, add calendar items, alarms, and notes, add agent projects, add AI settings, project group chats, run history, persistent timers and stopwatches, and add user timezone preferences + durable clock notifications for the server scheduler. Existing databases are upgraded in place — migrations never wipe accounts or projects.

**Hosted Supabase (quickest):**

1. Open **SQL Editor → New query** and run each migration file in order:
   - `20261229000000_init_graize.sql`
   - `20261230000000_private_dms.sql`
   - `20261230000100_calendar_notes_time.sql`
   - `20261230000200_projects.sql`
   - `20261230000300_ai_agents.sql`
   - `20261231000000_server_scheduler.sql`
   - `20261231000001_curio_search.sql`
2. Or, with the Supabase CLI:

   ```bash
   npx supabase@latest link --project-ref <your-project-ref>
   npx supabase@latest db push
   ```

If you already applied older migrations previously, only run the newer files (or `db push`).

**Local Supabase stack (Docker required; not needed for Graize's local mode):**

```bash
npx supabase@latest start
npx supabase@latest db reset
```

`supabase/config.jsonc` is already set up for local Supabase development, including `enable_confirmations = false`. `supabase start` prints the API URL and the publishable/anon key; put those into `.env.local` along with `DATA_BACKEND=supabase` (the default API URL is `http://127.0.0.1:54321`).

### 3. Turn off email confirmation for username accounts

Graize accounts log in with **username + password**, not email. Each username is mapped to a deterministic internal address (`<username>@users.graize.app`) for Supabase Auth. No mail is ever sent there.

For sign-up to log the new account in immediately, email confirmation must be off:

- **Hosted:** Supabase Dashboard → **Authentication → Sign In / Providers → Email** → keep Email enabled and turn **Confirm email** off.
- **Local Supabase stack:** already disabled in `supabase/config.jsonc`.

If confirmation is left on, new accounts are created but cannot complete sign-in because there is no real inbox to confirm from.

### 4. Run the app

```bash
npm run dev
```

## How it works

### Backend selection

`src/lib/backend.ts` picks the backend: `DATA_BACKEND=local` forces local, `DATA_BACKEND=supabase` forces Supabase, and otherwise Supabase is chosen when its URL and key are configured (local mode when they are not). Server Actions and data loaders branch on `isLocalBackend()`; Supabase paths remain intact.

### Authentication and profiles

- `src/actions/auth.ts` handles sign-up, login, and logout for both backends.
- **Supabase mode:** `src/lib/supabase/proxy.ts` (wired through `src/proxy.ts`) refreshes the session on every request. `src/lib/auth.ts` verifies the session with `supabase.auth.getClaims()`, and a database trigger (`handle_new_user`) creates the `profiles` row from sign-up metadata.
- **Local mode:** `src/lib/local/auth.ts` hashes passwords with scrypt, stores sessions in `graize_local.sessions`, and sets the HTTP-only session cookie. The same `handle_new_user` trigger creates profiles when rows are inserted into the embedded `auth.users` table. The proxy skips Supabase entirely.
- `requireProfile()` protects the signed-in layout, and every Server Action checks the session again.
- Usernames are lowercase, 3–20 characters (`a–z`, `0–9`, `_`). `edit` is reserved because `/profile/edit` is a route. Usernames are immutable — the UI does not allow changing them, and a database trigger plus column-level privileges reject any attempt to change one directly.

### Classrooms and private messaging

- **Create/join:** the owner inserts a classroom; a trigger adds them as an `owner` member. Codes are six characters from an unambiguous alphabet (no `0`, `O`, `1`, or `I`). Joining goes through the `join_classroom(code)` function.
- **Starting a DM:** `get_or_create_direct_conversation(other_user_id)` verifies that both accounts share at least one classroom, stores the pair in canonical order (one conversation per pair), and returns the conversation id. There are no direct inserts into `direct_conversations`.
- **Sending:** `sendDirectMessage` inserts through a Server Action (or a direct table insert under RLS). In Supabase mode the browser listens to Realtime `postgres_changes` on `direct_messages`; in local mode the thread polls a `fetchNewDirectMessages` Server Action and deduplicates by message id.
- **Inbox and classmates:** SQL functions `list_direct_conversations()` and `list_classmates()` power the Messages inbox and "Start a private chat" list identically in both modes. `list_classmates()` returns only people who share a classroom with the signed-in user.
- **Privacy:** conversations and messages are readable only by their two participants; senders are enforced by RLS (`sender_id = auth.uid()`). A non-participant gets a 404-style not-found screen.
- The original central `messages` table and its Realtime publication entry are removed by the private DMs migration.

### Calendar, alarms, and notes

- **Calendar:** `calendar_items` stores both `event` and `task` rows with title, description, start (`starts_at`), optional end, all-day flag (events), completed flag (to-dos), and a colour key. Check constraints enforce sensible shapes (end after start, to-dos have no end/all-day, events are never completed). `src/components/calendar/` renders Month, Week, and List views entirely in the viewer's local timezone (List is the default on small screens) and calls Server Actions for create/update/complete/delete.
- **Time:** alarms live in the `alarms` table (hour, minute, label, enabled). Saved countdown timers live in `countdown_timers` (label, duration, `started_at`, `ends_at`, optional agent id); starting a timer in the browser also creates a shared timer record, pausing/resetting removes it, and agents can start/list/cancel timers. Saved stopwatches live in `stopwatches` (`running`, `started_at`, `accumulated_ms`) and can be controlled from the Stopwatch tab or the agent Clock tools. The Time workspace runs one-second clock updates and checks enabled alarms against local time, remembering fired alarms per day in `localStorage`; browser timers and alarms show a ringing overlay with a **Stop!** button. Audio uses the Web Audio API and degrades gracefully if the browser blocks it.
- **Notes:** `notes` stores the title plus raw Markdown (up to 100,000 characters). The Notes editor shows friendly formatting buttons instead of asking kids to know Markdown syntax: each button wraps the selected text (Bold, Italic, Code) or prefixes the selected lines (Heading, List, Numbers, Checklist, Quote) and then keeps the right text selected so typing replaces the placeholder. Pressing Enter while the caret sits before a closing `**`, `*`, or backtick steps past the marker first so formatting stays paired. `react-markdown` + `remark-gfm` render the preview without raw HTML, so notes are safe to render. Saves happen through a Server Action with Ctrl/⌘+S support.

### DeepSeek AI agents

- **Tables:** `projects` (title, description, owner, published flag + timestamp), `project_agents` (name, mascot, `scripts jsonb`, `trigger_specs jsonb`, `trigger_state jsonb`, sort order), `user_ai_settings` (per-user DeepSeek key + model), `user_curio_settings` (per-user CurioSearch/Tavily key), `user_preferences` (per-user timezone for the background scheduler), `user_notifications` (durable server-generated clock alerts: `alarm_ring`, `timer_finished`), `project_chat_messages`, `project_runs`, `countdown_timers`, and `stopwatches`.
- **Recipe format (`src/lib/projects/blocks.ts` + `src/lib/projects/script-ops.ts`):** agents hold 1–6 Start when hats (trigger text up to 300 characters) each containing a block stack, plus exactly one Stop when goal (up to 1,500 characters), plus any number of unattached **loose blocks** at the workspace top level (parsed/validated but ignored by runtime and trigger engine), and one of six mascots (`pip`, `kitty`, `froggy`, `bot`, `bear`, `fox`). Projects hold 1–6 agents. Stack blocks include Add tools from (`use_tools`, including CurioSearch), Let DeepSeek work (`run_ai`), Message my project chat (`project_message`), private classmate DM (`message_send`), Wait, Finish up (`stop_agent`), Calendar actions, Notes actions, Clock alarm, and C-blocks `if` / `repeat` / `repeat_until` / `forever`. Semantic conditions store natural-language `text` plus parsed runtime fields (`reporter` from `calendar_next_title`, `calendar_todo_count`, `calendar_today_count`, `notes_count`, `note_content`, `message_last_any`, `message_last_from`, `classmates_count`, `clock_time`, `alarms_count`; `arg`; `op`; `value`) plus `description`, `parsedHash`, `parseStatus`, `parseError`. Save-time parsing uses `condition-parser.ts` (forced DeepSeek `set_condition_spec` call, cached by text hash); legacy structured conditions are normalized to readable text. The old Say block remains removed; validation enforces IDs, types, text limits, times, nesting depth ≤ 6, and ≤ 160 blocks per agent, before every save and every run. Tree operations (insert, remove, move, duplicate, drag/drop targets) live in `script-ops.ts`.
- **DeepSeek client (`src/lib/deepseek.ts`):** calls `POST {DEEPSEEK_API_BASE:-https://api.deepseek.com}/chat/completions` with `model: deepseek-flash` (DeepSeek V4.1 Flash 1214), `thinking: { type: "disabled" }`, OpenAI-compatible function tools, and `stream: false`. The API key is resolved server-side from `user_ai_settings` first and `DEEPSEEK_API_KEY` second. Key-save verifies with DeepSeek before storing; friendly errors cover invalid keys (401/403), out-of-credit (402), rate limits (429), timeouts, and network failures. Keys are never returned to the browser after saving (only `••••1234` and whether a server key is active).
- **LLM trigger parsing (`src/lib/projects/trigger-parser.ts`):** each Start when text is parsed with a forced `set_trigger_spec` tool call using the user's local date/time/timezone for context. The structured spec supports `manual`, `clock_time` (time/date/daysOfWeek), `alarm_ring` (time/label filter), `timer_finished` (exact durationSeconds), `direct_message` (senderPrefix, senderName, senderUsername, contentContains), `project_message` (source any/owner/agent + sender/content filters), `calendar_event_start`, `task_due`, and `unknown`. Results are cached per script in `trigger_specs` with a hash of the text; changed wording is re-parsed on Save or when the key is connected. Examples: “the clock strikes midnight” → `clock_time 00:00`; “a 2-minute alarm goes off” → `timer_finished 120`; “a person whose name starts with the letter A messages me” → `direct_message senderPrefix "A"`.
- **Hybrid runtime (`src/lib/projects/runtime.ts`):** for each run, `HybridAgentRunner` first executes the Start when stack deterministically in order (no LLM): `use_tools` just announces tools for the AI step; `project_message` / `message_send` / Calendar / Notes / Clock blocks call `AgentToolbox` directly; `wait` sleeps; `if` / `repeat` / `repeat_until` / `forever` evaluate pill reporters against real data (caps: 240 harness steps, 12 Forever turns, 50 Repeat-until turns); `stop_agent` marks goal success and skips any AI. At an explicit `run_ai` block — or automatically at the end if the Start stack has no `run_ai` — the DeepSeek step builds a system prompt with the agent name, project title, owner, trigger (text + parsed meaning + event details), tools enabled by the combined `use_tools` blocks, local date/time/timezone, and the Stop when goal, plus recent project-chat messages (including deterministic messages posted earlier in this run). It sends tool definitions to DeepSeek and loops up to 8 model turns / 28 tool calls per AI step: assistant tool calls are executed and returned as `role: "tool"` observations, repeating until `finish_task(goal_reached, summary)` or an answer without tool calls (`goal_reached: true`). Runs allow up to 4 AI steps / 60 total tool calls. `finish_task(false)` or a missing key marks a friendly failure; if the agent never spoke in the project chat, the runtime posts one automatic “I couldn't finish yet” note under the agent's name. Manual harnesses need no key; the AI step reports a friendly missing-key error and trailing manual blocks still run. Every block step, thinking step, tool call, observation, project-chat post, and finish is recorded as a `RunEvent` trace and stored in `project_runs`.
- **Tools exposed to DeepSeek:**
  - Always: `project_chat_read`, `project_chat_send` (the agent's only voice — posts under its own name in the project group chat), and `finish_task`.
  - Calendar (when enabled): `calendar_list`, `calendar_create_event`, `calendar_create_todo`, `calendar_complete_todo`, `calendar_delete_item` — ISO 8601 date-times with timezone offsets, real rows in `calendar_items`.
  - Clock (when enabled): `clock_get_now`, `clock_set_alarm`, `clock_list_alarms`, `clock_delete_alarm`, `clock_start_timer`, `clock_list_timers`, `clock_cancel_timer`, `clock_stopwatch` (`start|stop|reset|read`) — real alarms, saved timers, and saved stopwatches.
  - Notes (when enabled): `notes_list`, `notes_read`, `notes_create`, `notes_update`, `notes_append`, `notes_delete` — tool descriptions tell the model content is real Markdown (headings, bold/italic, lists, checklists, quotes, tables, links, code blocks), rendered by the same safe `react-markdown` + `remark-gfm` preview as Notes.
  - Messages (when enabled): `messages_list_classmates`, `messages_list_conversations`, `messages_read_dm`, `messages_send_dm` — reads real classmate DM threads and sends real private DMs from the owner's account (shared class required).
  - CurioSearch (when enabled): `curio_search` — web research through Tavily (`src/lib/curio-search.ts`), returning an optional synthesized answer plus up to 8 source results with title/URL/snippet. The account key is resolved from `user_curio_settings` first and `TAVILY_API_KEY` / `CURIOSEARCH_API_KEY` second; missing keys produce a friendly observation telling the owner to open Edit → API keys & settings.
  - Tool calls are validated and errors are returned as observations so the model can recover; disabled-tool calls and unknown tools are refused. Every call still goes through the same RLS-checked data paths as the UI.
- **Server-side scheduler + trigger engine (`src/instrumentation.ts` + `src/lib/projects/server-scheduler.ts` + `src/lib/projects/trigger-engine.ts`):** Next.js calls `register()` when the Node server starts, which launches a background loop (default every 2 seconds) independent of any browser session. Each tick loads every profile's saved timezone/API key (account key or `DEEPSEEK_API_KEY`), processes due saved timers and enabled alarms into idempotent `user_notifications` rows, then evaluates each user's triggers against per-trigger cursors stored in `trigger_state`: new incoming DMs (excluding the owner's own outgoing messages) matching sender/content filters; new project-chat messages (ignoring the agent's own messages, optionally from owner/another agent); local clock times (specific date/weekday filters, once per minute); enabled alarms at their local HH:MM; saved timers whose `ends_at` falls in the cursor window and matches `durationSeconds`; Calendar events starting or unfinished to-dos coming due in the window. First checks are baselined against the trigger's `parsedAt` so old events do not fire. Each matching Start when is claimed under a per-user lock (at most 4 triggered runs execute per tick, multiple triggers for the same agent can fire in one tick), its cursor state is persisted immediately, and the hybrid runner executes in a bounded background run queue so slow DeepSeek runs never block the next trigger check. The browser shell (`agent-heartbeat.tsx`) now just syncs the user's timezone and polls recent triggered runs for toasts (a small in-tab fallback runs only if no server scheduler is active). **Check triggers now** still forces an immediate tick for the studio's project.
- **Server-side clock alerts (`src/lib/local/notifications.ts` + `src/lib/projects/clock-alerts.ts`):** on each scheduler tick, due saved countdown timers and enabled daily alarms create `user_notifications` rows with dedupe keys (`timer:<id>`, `alarm:<id>:<date>:<HH:MM>`) in the owner's local timezone. Alerts are owner-readable via RLS, survive server restarts, and are consumed by the Time workspace (which polls pending alerts and marks them read on **Stop!**) — the same durable event source a future mobile notification client can use. Stopwatches are timestamp-based rows (`running`, `started_at`, `accumulated_ms`) so elapsed time remains accurate across tabs and restarts; start/stop/reset/read all go through server actions.
- **Manual Run:** `runProject(projectId, { timeZone })` runs every Start when harness for every agent through the hybrid runner; manual blocks work without a DeepSeek key, and AI steps use the configured key. The studio plays back the returned trace with speech bubbles, working mascot, office log, and highlighted blocks; **Skip to end** jumps to the finished state and each run is persisted to `project_runs`.
- **Project group chats:** `project_chat_messages` stores owner and agent messages (`sender_kind`, `agent_id`, `sender_name`, content, time). Each project has one chat named after the project, shown in Messages under **Project group chats** and at `/messages/project/<projectId>`; it is readable only by the owner (not published viewers). The owner can type messages, agents read them via `project_chat_read` and post via `project_chat_send`; agent bubbles render Markdown. Local mode polls every ~1.2s; hosted Supabase uses Realtime on `project_chat_messages`.
- **Publishing & saving:** `src/actions/projects.ts` saves project metadata + all agents in one validated Server Action and then re-parses triggers with DeepSeek. Publishing auto-saves first when needed. Owners see their own drafts (with a Draft preview showcase); other signed-in users can only read published projects including parsed trigger meanings, manual harness summary, tools, and goals — they cannot open the editor, read the project chat, or run someone else's agents.
- **Temporary verification shortcut:** `DEEPSEEK_API_BASE=http://127.0.0.1:4010` can point the client at a mock Chat Completions server. The local test suite used a mock implementing key verification, forced trigger parsing, and scripted multi-step tool calls; no real DeepSeek key is bundled or needed for local UI development.

### Database security

All app tables have row-level security enabled in both modes:

| Table | Who can read | Who can write |
| --- | --- | --- |
| `profiles` | Any signed-in user | Users can update only their own `name`, `bio`, `avatar_url` |
| `classrooms` | Members (and the owner) | Authenticated users can create rows they own; only the owner can update/delete |
| `classroom_members` | Members of that classroom | Inserts happen only through the trigger or `join_classroom`; members can delete only their own non-owner row |
| `direct_conversations` | The two participants | Created only through `get_or_create_direct_conversation` |
| `direct_messages` | The two participants | Participants can send only as themselves and delete only their own messages |
| `calendar_items` | Owner only | Owner only (select/insert/update/delete) |
| `alarms` | Owner only | Owner only |
| `notes` | Owner only | Owner only |
| `projects` | Owner, or any signed-in user when `published = true` | Owner only (create/update/delete/publish) |
| `project_agents` | Anyone who can view the parent project | Owner of the parent project only |
| `user_ai_settings` | Owner only | Owner only (select/insert/update/delete) |
| `user_curio_settings` | Owner only | Owner only (select/insert/update/delete) |
| `user_preferences` | Owner only | Owner only (select/insert/update/delete) |
| `user_notifications` | Owner only | Owner can read, delete, and update `read_at`; scheduler inserts with server privileges |
| `project_chat_messages` | Project owner only (never published viewers) | Project owner; agent messages must reference an agent that belongs to that project |
| `project_runs` | Project owner only | Project owner only |
| `countdown_timers` | Owner only | Owner only (select/insert/delete) |
| `stopwatches` | Owner only | Owner only (select/insert/update/delete) |

In Supabase mode, storage policies restrict avatar uploads, updates, and deletes to a folder named after the user's ID; the `avatars` bucket is public for reading with a 2 MB limit and JPEG/PNG/WebP only. Local mode mirrors this by keeping avatar files under `.data/uploads/avatars/` and validating paths on upload and serving.

## Project structure

```text
src/
  actions/                  Server Actions (auth, profile, classrooms, messages, calendar, time, notes, projects, ai)
  app/
    (auth)/login|signup    Public auth pages
    (app)/                 Signed-in area: home (tools launcher), projects, classes, messages (DMs + project chats), calendar, time, notes, profile
    api/avatars/...        Serves avatars written by local mode
    page.tsx               Public landing page
  components/
    auth/                  Login/signup forms and shell
    calendar/              Calendar workspace + event/task editor
    classrooms/            Classroom cards, forms, roster, actions
    messages/              Private DM room + project group chat room
    notes/                 Markdown editor and notes sidebar
    profile/               Profile views, project panel, edit form, avatar uploader
    projects/              Block palette/editor, AI key dialog, office stage, mascots, heartbeat, project studio, showcase, cards/forms
    time/                  Clock, timer, stopwatch, alarms workspace
  lib/
    deepseek.ts            Server-only DeepSeek Chat Completions client (deepseek-flash, tool calls)
    curio-search.ts        Server-only CurioSearch (Tavily) client, key status/save/remove/verify
    ai-settings.ts         Per-user / env DeepSeek key resolution and status
    backend.ts             Chooses local vs Supabase backend
    auth.ts                Server-side auth context and route guards
    data.ts                Data loaders (branches to local or Supabase)
    calendar-utils.ts      Local-timezone calendar helpers
    validation.ts          Zod schemas and shared field rules
    projects/
      blocks.ts            Agent block types, palette metadata, reporters, defaults, limits, save validation
      script-ops.ts        Immutable script tree helpers (insert, remove, move, duplicate, drag targets)
      triggers.ts          Trigger spec/cursor types, normalizer, friendly descriptions, hashing
      local-time.ts        Timezone-aware local date/time helpers
      trigger-parser.ts    LLM trigger parsing via forced DeepSeek tool call
      condition-parser.ts  Semantic If / Repeat until check parsing via forced DeepSeek tool call
      trigger-engine.ts    Server trigger engine: parse stale triggers, evaluate due events, claim + run agents
      server-scheduler.ts  Persistent Node background loop (triggers + clock alerts + run queue)
      clock-alerts.ts      Pure due-timer/due-alarm -> durable notification helper
      agent-toolbox.ts     RLS-checked Calendar/Notes/Clock/Messages/Project-chat tool implementations
      runtime.ts           Hybrid deterministic harness + DeepSeek agentic loop, tool schemas/dispatch, trace + run summaries
      run-types.ts         Run trace, run record, tick result types
    local/                 Embedded Postgres connection, auth, DMs, project chats, calendar, alarms, timers/stopwatch, notes, preferences, notifications, avatars, projects, AI settings
    supabase/              Browser client, server client, service-role scheduler client, proxy session refresh
  instrumentation.ts       Starts the server-side scheduler when the Node server boots
  proxy.ts                 Next.js 16 proxy entry
supabase/
  config.jsonc             Local Supabase CLI config
  migrations/              Initial schema + private DMs + calendar/time/notes + projects + AI agents + server scheduler + CurioSearch key migrations
  seed.sql                 Empty placeholder for seed data
scripts/
  reset-local-data.mjs     Clears .data/ for a fresh local database
```

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server; initializes local migrations automatically when Supabase is not configured |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run TypeScript without emitting files |
| `npm run local:reset` | Delete `.data/` (embedded database, sessions, uploaded avatars) |

## Current limitations and next steps

- **Server-side triggers require the Graize Node server to stay running** (`npm run dev` or `npm run start`); local mode needs no extra setup because the scheduler starts with the server process. In Supabase/serverless deployments where the Node process is not long-lived, configure a long-running Node host with `SUPABASE_SERVICE_ROLE_KEY` or use an external cron; the browser shell still has an in-tab fallback when no server scheduler is active (and note some Supabase RPC-based DM tool paths rely on `auth.uid()` and are not yet live-tested under background service execution). Missed timer/Calendar events are caught up using per-trigger cursors, but clock-time and alarm triggers only fire if a scheduler tick lands within the matching local minute. Each AI step is capped at 8 DeepSeek turns / 28 tool calls, each run at 4 AI steps / 60 tool calls, each manual harness at 240 steps, and each tick at 4 triggered runs; runs execute on a small background queue (2 at a time) so slow DeepSeek calls do not delay trigger checks.
- **DeepSeek costs & hosted limits** — each trigger parse and each AI step calls the DeepSeek API with the user's key (or `DEEPSEEK_API_KEY`); purely manual harnesses need no key or API calls. Long multi-tool runs can take tens of seconds and may need a longer serverless function timeout on hosted deployments. The real DeepSeek endpoint was not exercised in the local test environment; verification used a mock Chat Completions server with the same request/response shape (`deepseek-flash`, tools, `thinking.disabled`).
- **CurioSearch costs & limits** — CurioSearch calls the Tavily API with the user's key (or `TAVILY_API_KEY`); `curio_search` is capped at 1–8 results per call by the model tool schema. If no CurioSearch key is added, the rest of the app still works and `curio_search` returns a friendly missing-key observation. The real Tavily endpoint was not exercised in the local test environment; verification used a local mock implementing the same POST `/search` shape.
- **Semantic If / Repeat until checks require a DeepSeek key for fresh parsing** — changing a check's wording shows “Save to let DeepSeek understand this check”; saving calls `set_condition_spec` and stores the parsed meaning in the block. Without a key the last saved structured meaning (or default) is kept for deterministic manual runs, while the editor shows a “needs key” warning. Legacy structured conditions are converted to readable text on the next save.
- **Trigger parsing is semantic but bounded** to the observable events listed above (local clock time, existing alarms, saved countdown timers, incoming DMs, project-chat messages, Calendar event starts, to-do due times, manual Run). Triggers the parser cannot map become `unknown` and never auto-fire (but manual Run still works). Alarm triggers require the alarm to exist in the owner's Time tool; timer triggers require a saved countdown timer (starting the Time-tab timer creates one).
- **Recipe limits** — projects hold up to 6 agents, each with 1–6 Start when triggers, up to 160 blocks, nesting depth 6, and exactly one Stop when goal. Unattached loose blocks can sit on the canvas but are ignored at run time (just like Scratch). There is no free-form code editing, block export/import yet (the File → Export item is a disabled placeholder), or real-time collaboration yet. Deterministic audio/visual effects like Say or sprite motion are not part of the language; agents communicate through real project-chat and DM messages.
- **Project sharing** — published projects are readable by any signed-in Graize user with the link/profile; project chats and runs stay private to the owner. There is no public logged-out gallery, comment thread, or "remix/copy project" action yet. Visitors see a read-only showcase; agents can only be run by their owner on the owner's own tools.
- **API key storage** — keys are stored in `user_ai_settings` with owner-only RLS (plaintext at rest in Postgres, not returned to the browser after saving). Use a dedicated DeepSeek key with a spending limit, and add app-level encryption/KMS before running this for a broad production audience.
- **Local database preservation** — `.data/` is preserved across restarts, migrations, code changes, and test runs. Never delete it automatically; use `GRAIZE_LOCAL_DATA_DIR` for throwaway test databases and only run `npm run local:reset` manually.
- **Password reset** is not available with username-only accounts. Adding a recovery email or an admin-assisted reset flow would be needed before relying on this for production.
- **Usernames cannot be changed** after sign-up because they identify the login account.
- **DMs are text-only**, require a shared classroom to start, and are limited to the 200 most recent messages in a thread. Project group chats are owner-only and not shown to published-project viewers.
- **Local DMs and project chats poll** for new messages instead of using websockets; Supabase mode uses Realtime.
- **Timers and alarms are processed on the server**, and finished-timer/alarm-ring notifications persist in `user_notifications` so they can ring when Time is opened later (and can feed a future mobile notification client). Live ringing/beeping still only plays in an open Graize page; there are no OS push notifications or mobile app yet.
- **Calendar events** show on their start date in Month/Week views (multi-day ranges are kept as event data and listed in List view on their start date); recurring events and drag-and-drop are not implemented yet.
- **Notes formatting buttons** insert Markdown markers around the selected words rather than hiding them; the Preview tab shows the formatted result.
- **Local mode is single-process** and stores data in `.data/`; it is meant for local development. For a deployed multi-user instance, configure Supabase mode.
- There is no rate limiting on join-code attempts; codes are random six-character values, but a production deployment with public sign-ups should add throttling.
