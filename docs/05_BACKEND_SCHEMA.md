# Backend Schema Documentation

*PostgreSQL entities, relationships, API routes and WebSocket event contracts.*

| **Document control** | **Details** |
| --- | --- |
| Version | 1.0 (PRD aligned to product baseline v1.2) |
| Product | Study Haven |
| Status | Proposed — pre-development |
| Primary platform | Desktop web browser |

## 1. Backend Architecture

Use a modular monolithic Spring Boot application for the initial release. Keep module boundaries clear so services can be extracted later only if scale or operational needs justify it.

- Authentication and users; profiles and settings; friends; study rooms and membership; tasks; study sessions and shared timers; cat simulation; typing arena; quests and rewards; furniture and inventory; sound presets.

## 2. Database Conventions

- Use snake_case for table and column names.

- Use UUID primary keys where appropriate.

- Use foreign keys, unique constraints and check constraints.

- Use TIMESTAMPTZ and store timestamps in UTC.

- Use transactions for purchases and reward claims.

- Use Flyway migrations; do not make undocumented production schema changes.

## 3. Entity Catalogue

| **Entity** | **Key fields (summary)** | **Purpose** |
| --- | --- | --- |
| users | id UUID PK; email VARCHAR(255) UNIQUE NOT NULL; password_hash VARCHAR(255) NOT NULL; account_status VARCHAR(30); email_verified BOOLEAN; created_at; updated_at. | Authentication account. |
| user_profiles | user_id UUID PK/FK users; username VARCHAR(40) UNIQUE; display_name VARCHAR(60); avatar_id; level INTEGER; xp BIGINT; coins BIGINT; study_streak INTEGER; total_study_seconds BIGINT; timestamps. | Public profile and progression. |
| user_settings | user_id UUID PK/FK; theme; master_volume REAL; music_volume REAL; sound_volume REAL; default timer durations; reduced_motion BOOLEAN; timezone VARCHAR(60); updated_at. | User preferences. |
| friendships | id UUID PK; requester_id and addressee_id UUID FK users; status (pending or accepted; a declined request is deleted); one row per pair; created_at; updated_at. | Friend requests and relationship status. |
| study_rooms | id UUID PK; owner_id UUID FK users; room_name; room_type; room_code UNIQUE; maximum_members; room_status; timestamps. | Room metadata. |
| room_members | id UUID PK; room_id UUID FK; user_id UUID FK; role; joined_at; last_active_at. | Room participation and role. |
| room_invitations | id UUID PK; room_id; inviter_id; invitee_id; invitation_code; status; expires_at; created_at. | Invitation lifecycle. |
| room_messages | id UUID PK; room_id; sender_id; message TEXT; created_at. | Room chat history. |
| tasks | id UUID PK; user_id UUID FK; room_id UUID nullable FK; title; description; priority; status; scope; due_date DATE plus optional due_time TIME (a wall-clock time on that day in the user's own time zone; needs a due_date); assigned_to nullable (added with shared tasks); completed_at; timestamps. Priority low/medium/high/urgent; status todo/in_progress/done; at most 500 tasks per user. room_id and scope 'room' arrive with shared tasks (Phase 9). | Personal or shared tasks. |
| study_sessions | id UUID PK; user_id UUID FK; room_id nullable FK; session_type; started_at; ended_at; duration_seconds; completed BOOLEAN; created_at. UNIQUE (user_id, started_at, session_type, ended_at) so a retried upload is ignored. Every focus session adds the time studied to total study time, including one stopped early (completed = false); breaks and the stopwatch do not. | Study history. |
| shared_timer_sessions | id UUID PK; room_id UUID FK; host_id UUID FK; session_type; status; duration_seconds; started_at; paused_at; ends_at; created_at. | Authoritative shared timer state. |
| cats (built, V5) | id UUID PK; owner_id UUID FK users, UNIQUE (one cat per user); variant_id SMALLINT FK cat_variants; cat_name; personality; hunger, thirst, energy, happiness, playfulness SMALLINT; current_state; position_data JSONB; last_simulated_at; timestamps. | Cat identity and persistent state. |
| cat_interactions | id UUID PK; cat_id UUID FK; user_id UUID FK; interaction_type; started_at; ended_at; interaction_data JSONB. | Cat interaction history. |
| cat_variants | id SMALLINT PK; code VARCHAR UNIQUE; breed; color; display_name; asset_path nullable; available BOOLEAN; UNIQUE (breed, color). | Catalogue of 90 selectable cat breed/colour variants. |
| cat_items | id UUID PK; cat_id UUID FK; item_type; quantity; updated_at. | Food, water and toy resources. |
| typing_passages | id UUID PK; title; content TEXT; category; difficulty; language; active BOOLEAN; created_at. | Practice passage catalogue. |
| typing_attempts | id UUID PK; user_id UUID FK; passage_id nullable FK (added when the passage catalogue is stored server-side); client_attempt_id UUID, UNIQUE per user (makes retries safe); mode; difficulty; duration_seconds; raw_wpm NUMERIC(7,2); net_wpm NUMERIC(7,2); accuracy NUMERIC(5,2); cpm NUMERIC(10,2); language nullable (programming only); correct_characters; incorrect_characters; errors; consistency nullable; completed_at. The server recomputes raw WPM, net WPM and CPM from the character counts and duration and rejects results that do not match. | Typing results and history. |
| typing_race_rooms | id UUID PK; room_id UUID FK; passage_id UUID FK; status; duration_seconds; started_at; ended_at. | Typing race session. |
| typing_race_participants | id UUID PK; race_id UUID FK; user_id UUID FK; final_wpm; accuracy; final_rank; completed_at. | Race participant results. |
| daily_quests | id UUID PK; title; description; quest_type; target_value; xp_reward; coin_reward; active BOOLEAN. | Quest definitions. |
| user_daily_quests | id UUID PK; user_id UUID FK; quest_id UUID FK; progress; status; assigned_date DATE; completed_at. | Per-user daily quest assignment. |
| achievements | id UUID PK; name; description; achievement_type; requirement_value; xp_reward; coin_reward. | Achievement definitions. |
| user_achievements | id UUID PK; user_id UUID FK; achievement_id UUID FK; unlocked_at. | Unlocked achievements. |
| reward_transactions | id UUID PK; user_id UUID FK; transaction_type; currency_type; amount BIGINT; reference_type; reference_id nullable; created_at. | Auditable currency ledger. |
| furniture_items | id UUID PK; name; category; description; price BIGINT; asset_path; available BOOLEAN. | Furniture catalogue. |
| user_inventory | id UUID PK; user_id UUID FK; furniture_id UUID FK; quantity; purchased_at. | Owned furniture. |
| room_furniture | id UUID PK; room_id UUID FK; inventory_id UUID FK; position_x/y/z REAL; rotation_y REAL; scale_data JSONB; placed_at. | Placed room objects. |
| sound_presets | id UUID PK; user_id UUID FK; preset_name (UNIQUE per user, ignoring case); created_at. | Saved audio mixes. |
| sound_preset_items | id UUID PK; preset_id UUID FK; sound_type; volume REAL; enabled BOOLEAN; intensity INTEGER. | Individual preset sources. |

## 4. Relationship Summary

- users 1:1 user_profiles and user_settings.

- users 1:N tasks, study_sessions and typing_attempts; users 1:1 cats.

- cat_variants 1:N cats.

- users N:M study_rooms through room_members.

- study_rooms 1:N room_messages, shared_timer_sessions and shared tasks.

- cats 1:N cat_interactions and cat_items.

- typing_passages 1:N typing_attempts and typing_race_rooms.

- users N:M achievements through user_achievements.

- users N:M furniture_items through user_inventory.

- users N:M daily_quests through user_daily_quests.

| **Schema decisions (confirmed)  **Each user has exactly one cat, owned by the user and not attached to a room. There is no adoption flow: the user chooses one of 90 preset breed/colour variants (cat_variants) and may change it later. The cat has no stored room; it follows its owner into whichever room the owner enters. The schema remains a logical baseline until the final migrations are reviewed. |
| --- |

## 5. API Structure

Base path: /api/v1

### Authentication

- POST /auth/register

- POST /auth/login

- POST /auth/logout

- POST /auth/refresh

- POST /auth/forgot-password

- POST /auth/reset-password (completes the forgot-password flow; revokes all sessions)

- POST /auth/verify-email (completes email verification; login is refused until the email is verified)

- POST /auth/resend-verification (sends a new verification link; same answer whether or not the address is registered)

- GET /settings, PATCH /settings (theme, reduced motion and Pomodoro lengths are used by the app)

### Users

- GET /users/me

- PATCH /users/me

- GET /users/me/statistics

- GET /users/{userId}/profile

### Friends (built in Phase 9a)

- GET /friends (friends, requests received, requests sent)

- POST /friends/requests (by exact username; no user search; if the other person already asked you, you become friends; 20 requests per hour)

- PATCH /friends/requests/{requestId} (action accept or decline; only the person asked; declining deletes the request)

- DELETE /friends/{friendId} (friendId is the other user's id; removes a friend, or cancels a request you sent)

### Rooms (built in Phase 9a)

- POST /rooms (name up to 40, public or private, 2 to 8 people, default 8; the creator is the host)

- GET /rooms (open public rooms plus every open room you are in)

- GET /rooms/{roomId} (members see the room code and member list; a private room you are not in is 404)

- POST /rooms/{roomId}/join (public: free; private: needs the room code or an unexpired invitation; full is 409 ROOM_FULL)

- POST /rooms/join-by-code (added, approved: joins with a room code or an invitation code; 10 tries per 10 minutes)

- POST /rooms/{roomId}/leave (the host leaving passes hosting to the longest-standing member; the last person out closes the room)

- POST /rooms/{roomId}/invitations (any member may invite one of their friends; valid 24 hours)

- GET /invitations and PATCH /invitations/{invitationId} (added, approved: the invitations you received; action accept or decline)

Limits chosen in Phase 9a (not in the original documents): at most 5 open rooms per user, 200 friends, 50 pending requests sent. Live presence (9b), the shared timer, shared tasks and chat (9c) and cat synchronisation (9d, not built yet) came later.

### Room tools (built in Phase 9c; every call needs membership of an open room, otherwise 404)

Shared timer, a Pomodoro that any member sets up and controls (added, approved):

- GET /rooms/{roomId}/timer (config, phase focus/short/long, status idle/running/paused/completed, focusDone, durationMs, elapsedBeforeMs, runStartedAt, serverNow, controlledBy = the last member who changed it)

- POST /rooms/{roomId}/timer/start (focusMin, shortMin, longMin, sessions, shortEvery, longEvery; minutes 1 to 600, counts 1 to 99; 409 TIMER_ACTIVE while running or paused)

- POST /rooms/{roomId}/timer/pause (409 NOT_RUNNING), /resume (409 NOT_PAUSED), /reset

The server owns the clock: phases advance on their own (after a long break or the last focus session the run completes), and a running timer is picked up again after a server restart. Clients count down from serverNow, so a wrong device clock changes nothing. Focus time is credited to each member while they are present in the room: a finished phase saves a completed focus session for everyone present for the whole phase; a reset, or leaving the room, saves only the time studied as an unfinished session. Paused time and breaks earn nothing. Credited sessions carry room_id.

Shared tasks (stored in tasks with scope 'room' and room_id; they never appear in personal task lists):

- GET /rooms/{roomId}/tasks, POST /rooms/{roomId}/tasks (title up to 120, priority, optional assignedTo, optional client id for safe retries: 409 ID_TAKEN)

- PATCH /rooms/{roomId}/tasks/{taskId} (title, description, priority, status todo/in_progress/done, assignedTo; the nil UUID clears the assignee), POST .../complete

- DELETE /rooms/{roomId}/tasks/{taskId} (the host or the person who made it; otherwise 403)

Chat (text only):

- GET /rooms/{roomId}/messages (the last 200, oldest first), POST /rooms/{roomId}/messages (1 to 500 characters, stored and shown as plain text), DELETE /rooms/{roomId}/messages/{messageId} (the host or the sender; otherwise 403)

Limits chosen in Phase 9c (not in the original documents): 100 tasks per room, 8 chat messages per 10 seconds per person (429), only the newest 200 messages kept. Leaving a room clears your task assignments in it.

### Tasks and sessions

- GET /tasks

- POST /tasks

- PATCH /tasks/{taskId}

- DELETE /tasks/{taskId}

- POST /tasks/{taskId}/complete

- POST /study-sessions

- GET /study-sessions/history

### Cat

- GET /cats/me (added, approved: the signed-in user's cat; 404 until one is saved)

- PUT /cats/me (added, approved: chooses the variant and name and saves the cat's needs and position; creates the cat on the first call, so there is no adopt flow)

- GET /cats/{catId} (built: owner only; another user's cat is 404 until friends and rooms exist in Phase 9)

- GET /cats/{catId}/status (built: owner only)

- POST /cats/{catId}/interactions (not built, by choice: the interaction history was skipped in 10d, so there is nothing for it to record; petting, feeding and play already work in the room and over the live channel)

- PATCH /cats/{catId}/items (built in 10d: body {food?, water?, toy?}, each the id of an item you own or null to take it off; fields left out stay as they are; 404 if the cat is not yours or the item is not owned, 400 if the item is the wrong kind)

- GET /cats/me/items (added in 10d, approved: what is equipped on your cat; 404 until the cat is saved)

### Sound presets (added, approved: the schema had the tables but no endpoints)

- GET /sound-presets

- POST /sound-presets (name up to 40 characters, unique per user ignoring case; 1 to 8 sounds from the mixer list; volume 0 to 1; intensity 0 to 5; at most 20 presets; an optional client id makes a retry safe)

- DELETE /sound-presets/{presetId}

### Typing

- GET /typing/passages (not built: the app generates its own passages locally)

- POST /typing/attempts

- GET /typing/history

- GET /typing/statistics

### Quests and furniture

- GET /quests/daily (built in 10a: today's three quests for the user's own local day, assigned on first opening; each carries its progress, reward and status active, completed or claimed; also the reset time and time zone)

- POST /quests/{questId}/claim (built in 10a; questId is the id of today's quest as returned by GET /quests/daily; 409 NOT_COMPLETED, ALREADY_CLAIMED or QUEST_EXPIRED; grants the XP and coins once, in one transaction)

- GET /rewards/summary (added in 10a, approved: level, XP, XP into the level and needed for the next, coins and study streak)

Phase 10a design notes (the documents give no numbers; they are all in RewardRules.java):

- Server-authoritative. XP and coins are granted only from facts the server stored: a saved focus session (including time studied in a shared room), a completed personal task, a saved typing attempt, a claimed quest. The ledger (reward_transactions) holds one row per currency, and a unique index on (user, reference type, reference id, currency) makes every award happen once. Only things from the last 48 hours earn.

- Focus time: 1 XP per full minute and 1 coin per 2 minutes studied, plus 10 XP and 10 coins for a finished session; stopping early keeps the time studied. At most 480 minutes a day earn. Personal tasks: 5 XP and 5 coins, up to 10 a day (shared room tasks earn nothing). Typing: a test of 20 seconds or more at 80% accuracy or better earns 5 XP and 2 coins plus 1 XP per 10 net WPM (up to 10), up to 10 a day.

- Coin rates were raised on request after 10d (migration V12 doubles the daily quest coin rewards; the other rates are in RewardRules.java).

- Levels: total XP for level L is 50 x L x (L - 1): level 2 at 100, level 3 at 300, level 4 at 600.

- Study streak: consecutive local days with at least 10 focus minutes, ending today or, if today has not counted yet, yesterday.

- Days follow the time zone saved in user_settings.timezone, which the browser sets after login. Quests: 3 a day of different kinds, chosen at random from daily_quests (13 seeded definitions: focus minutes, finished focus sessions, tasks, typing tests and, only for someone who is in an open room, studying in a shared room). Progress is counted from the day's stored data; a finished quest can be claimed only on its own day.

- Achievements (10b): GET /achievements (added, approved) lists the 20 badges with progress and unlock time. Study time: total hours studied (1, 5, 10, 25, 50, 100, 250) and the longest single focus session (30, 60, 120 minutes). Typing: tests finished (1, 10, 50, 100), best net WPM (30, 50, 80, 100) and flawless tests of 20 seconds or more (1, 10). Each badge pays its XP and coins once when it unlocks (20 to 500 XP). Progress comes from stored data; study time that predates the reward window counts towards badges but earns no time reward. The tables achievements and user_achievements are as in the schema; achievement_type is one of study_hours, longest_session_minutes, typing_attempts, typing_wpm, typing_perfect.

- Table deviations: reward_transactions has one row per currency and transaction_type is one of focus, task, typing, quest, achievement; user_daily_quests.status is active, completed or claimed.

- GET /furniture (built in 10c: the shop catalogue, each item with an `owned` flag, its price, category, `assetPath` (the key of the model the client builds in code), footprint `width`/`depth` and `walkable`)

- GET /inventory (built in 10c: what you own, and whether and where each item is placed)

- POST /furniture/purchase (built in 10c: body {furnitureId}; takes the price in coins and adds the item, in one transaction that locks your profile row so two purchases cannot spend the same coins; 409 ALREADY_OWNED, 409 NOT_ENOUGH_COINS, 404 if the item is unknown or off sale; the spend is a ledger row of type purchase)

Phase 10c design notes (additions beyond the documents are marked):

- Own one of each, no selling (user_inventory is unique on user and item, quantity is always 1). Purchases are final.
- Layouts (added, approved): your personal room is GET /users/me/room/furniture, PUT /users/me/room/furniture/{inventoryId} with {x, z, rotationY} (place or move), DELETE the same path (back to inventory). A shared room you host uses the same three calls under /rooms/{roomId}/furniture; GET needs membership, PUT and DELETE need the host (403 otherwise). An item is in one place at a time: placing it elsewhere moves it. Everyone in a shared room sees the host's furniture.
- Rules the server checks: only quarter turns are accepted (anything else is 400); the item's footprint (width and depth swap on an odd quarter turn) must be fully inside the 10 x 8 room (400); solid items may not overlap other solid items in the same room (409 OVERLAP, touching edges is fine); rugs and the cat bed (`walkable`) may overlap anything. The server does not know the room's fixed furniture (desks, chairs, sofa, shelf, lamp, cat tree, plant, bowls), so the room editor keeps items off them; a client that skips that only gets items that stand on top of the fixed furniture, nothing else.
- Placed solid items block you and the cat. If one lands on you or the cat, you are moved to the nearest free spot.
- When the host leaves a shared room, what they placed there goes back to their inventory (room_furniture rows are removed and clients get a `reset` event). Hosting passes to the longest-standing member, who starts with an empty room.
- Table additions: furniture_items has `width`, `depth` and `walkable`; room_furniture has `owner_id` and a nullable `room_id` (null means the owner's personal room); reward_transactions.transaction_type also allows purchase (amount is the price, currency coins).
Phase 10d design notes (cat items):

- Cat items are sold in the same shop as furniture, one of each, and are never used up (the schema's cat_items.quantity is always 1). `furniture_items.kind` is furniture, food, water or toy; food, water and toys cannot be placed in rooms (400).
- cat_items (cat_id, item_type, quantity, plus furniture_id, added) holds what is equipped: one food, one water, one toy. Nothing equipped means plain kibble and tap water and no toy.
- Effects (the documents give none; numbers are in migration V11): food and water cheer the cat up by 5 or 10 (food) and 3 or 6 (water) when the bowl is refilled, only if the bowl was below half (so it cannot be farmed); a toy lies on the floor, the bored cat goes and plays with it for 8 seconds and gains 4, 6 or 8 playfulness a second.
- The cat's needs are still simulated in the browser, so the effects run there; the server stores and validates only what is owned and equipped.
- The toy is shown in your own view only; other people in a shared room do not see it.
- Not built: the interaction history (cat_interactions) and POST /cats/{id}/interactions; GET /cats/{id} stays owner-only.

### Settings

- GET /settings

- PATCH /settings

## 6. WebSocket Contract

Built in Phase 9b. Protocol: STOMP over WebSocket. The CONNECT frame must carry the header `Authorization: Bearer <access token>`; the handshake itself is open because browsers cannot add headers to it. Every later frame is checked: an expired token cuts the connection (the client reconnects with a fresh one), you may subscribe only to `/topic/rooms/{roomId}` for a room you are a member of and to `/user/queue/notifications`, and you may send only to `/app/rooms/{roomId}/move` (x, z, heading, moving), `/app/rooms/{roomId}/status` (idle, focus or break), and, added in 9d, `/app/rooms/{roomId}/cat` (your own cat as others see it: variantId 1 to 90, name up to 40, x, z, heading, state; 10 per second) and `/app/rooms/{roomId}/cat/pet` (ownerId; the owner and you must both be present, and you must be within 3.4 of their cat; 3 per 5 seconds) while you are present in that room. Invalid or too-frequent messages are dropped (20 moves per second, 10 status changes per 10 seconds). Position limits: x within 5, z within 4. Cats (9d): each member's own browser runs their cat and tells the room where it is and what it is doing; the server checks the values and relays them, and includes each present member's cat in `room.state` and `player.entered`. Others see a cat's look, name, position and activity, never its needs. Other members may pet a cat (the owner's app plays it and the cat's happiness rises as if the owner had petted it); only the owner feeds and waters it. A cat is shown only while its owner is in the room. Presence is kept in memory, so it works on one server instance only.

Endpoint: /ws. Room topic pattern: /topic/rooms/{roomId}. Private user notifications: /user/queue/notifications.

| **Event family** | **Event names** |
| --- | --- |
| Room | room.member.joined, room.member.left, room.state, room.removed (the last two added in 9b: your private channel gets the room's current players when you enter, and a notice if you are removed) |
| Player | player.position.updated, player.interaction (not built), player.entered, player.left, player.status.updated (the last three added in 9b) |
| Cat | cat.state.updated (9d; payload {variantId, name, x, z, heading, state}, never the cat's needs), cat.interaction.started (9d; payload {kind: pet, ownerId, byId}), cat.interaction.ended (not built: the owner's own cat state shows when the petting is over) |
| Timer | timer.state.updated (9c; payload is the full timer view) |
| Furniture | furniture.updated (10c, added; shared rooms only; payload {action: placed or removed, item} or {action: reset}; clients reload the layout) |
| Task | task.updated (9c; payload {action: created, updated or deleted, task}) |
| Chat | chat.message (9c; payload {action: created, message} or {action: deleted, id}) |
| Typing | typing.progress.updated, typing.race.completed |

Each event should include an event ID, event type, room ID when applicable, sender ID, server timestamp and payload. Validate room membership and permissions before publishing or accepting events.

## 7. Indexes and Constraints

- Index users.email and user_profiles.username.

- Index room_members.room_id and user_id.

- Index tasks.user_id, room_id and status where query patterns justify it.

- Index study_sessions.user_id and started_at.

- Index typing_attempts.user_id and completed_at.

- Index user_daily_quests.user_id and assigned_date.

- Constrain cat need values to 0–100.

- Prevent duplicate friendship pairs, race participants, quest assignments and reward claims.

## 8. Transactions and Data Integrity

- Purchases must atomically deduct currency and create inventory ownership.

- Quest rewards must be idempotent and granted only once.

- Room membership changes must enforce capacity and permissions.

- Use database transactions for multi-table state changes.

- Use server timestamps for competitive and shared-session records.

## 9. Migration and Backup

- Use Flyway versioned migrations.

- Maintain development, staging and production database environments.

- Back up production data and test restoration.

- Avoid destructive migrations without a reviewed migration plan.

## Phase 12a: room looks (added on request)
- Four looks: `study` (the original), `library`, `cafe`, `rooftop`. All have the same size, desk spot, shelf spot and cat corner, so saved layouts and the cat work in every look.
- `user_profiles.room_theme` is the look of a person's personal room (`GET/PUT /users/me/room/theme`, body `{theme}`; 400 for an unknown look).
- `study_rooms.room_theme` is the look of a shared room; the host picks it when creating the room (`theme` in `POST /rooms`, default `study`) and it is returned as `theme` in every room view. It cannot be changed afterwards.
- `room_furniture.theme` keeps a personal layout per look. Shared rooms have one layout per room. An item still lives in one place at a time.

## Phase 12b: seats, screens and cat care poses (client only, no schema change)

- Six seats in every look: four at two desks (two at the back-wall desk, two at a new desk along the left wall, each with its own screen) and two on a sofa along the right wall. Press E near a free seat to sit, E again to stand up. A seat someone else is in is not offered.
- Other people are drawn sitting without any new message: anyone standing still within about 12 cm of a seat's spot is shown in that seat. Their desk screen lights up too.
- Desk screens show an endless loop while someone sits there: scrolling code with a blinking cursor, then a clock over lo-fi waves, about 14 seconds each. Nothing on them is real data. With reduced motion they show one still picture.
- Petting walks you up to your cat and squats; feeding and watering walk you to the bowl and bend over. The bowl fills or the cat is stroked at the bottom of the bend. Pressing a movement key cancels the walk. Others do not see the squat or bend (they see you standing).
- Email verification was removed: accounts work immediately, `verify-email` and `resend-verification` are gone, migration V14 marks existing accounts as verified. Password reset still sends its link through the email sender, which only writes to the log until a real provider is configured.

## Phase 12c: recovery codes (password reset without email)

- `users.recovery_code_hash` (V15, nullable). Registering returns a 16-character code (shown as XXXX-XXXX-XXXX-XXXX, 80 bits, no 0/O/1/I) once; only a BCrypt hash is stored.
- `POST /auth/recover` `{username, code, password}`: sets a new password, signs out every session, spends the code and returns a replacement. Wrong code, unknown username and accounts without a code all give the same 400 `RECOVERY_FAILED` and take the same time. Limits: 5 failures per username and 10 per address in 15 minutes (429 after that). The code is matched ignoring case, spaces and dashes.
- `POST /auth/recovery-code` `{password}` (signed in): makes a new code that replaces the old one; needed for accounts made before codes existed.
- Whoever holds the code can reset the password, and a lost code with a forgotten password means the account cannot be recovered (the email reset still exists but only logs its link until a real provider is set up).


## Phase 12d: presence heartbeats

- The WebSocket broker and the game both send STOMP heartbeats every 25 seconds. A connection that goes silent (a laptop asleep, wifi gone) is closed by the server after about three missed beats (roughly 75 to 90 seconds), which removes the person from the room's "here" list. Before this, only a clean disconnect did.

## Phase 12e — Customizable character

- Migration `V16__character_look.sql`: `user_profiles.look jsonb` (null until the account has made its character).
- A `Look` is 12 required integers: body (0 female, 1 male), skin 0–7, hairStyle 0–7 (7 = bald), hairColor 0–9, topStyle 0–4 (4 = dress), topColor 0–11, bottomStyle 0–3, bottomColor 0–11, shoeStyle 0–2, shoeColor 0–9, hatStyle 0–8 (0 = none), hatColor 0–9. A missing or out-of-range field is a 400. Everything is free.
- `GET /api/v1/users/me/appearance` → `{look}` (`look` is null for a new account); `PUT` replaces it. After a PUT the live presence entry is updated and `player.look.updated {look}` is published to the player's rooms; `player.entered`/presence snapshots carry `look`.
- Frontend: a blocking "Create your character" screen is shown by `CharacterGate` in the logged-in shell to every account with no look (new accounts and existing ones after this update); it cannot be skipped. The look is edited later on Customization → Character. Your own avatar and everyone else's are built from the look (`room/player.ts`); a player without a look falls back to a colour picked from their id.
