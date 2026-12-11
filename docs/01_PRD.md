# Product Requirements Document (PRD)

*Product vision, target users, functional scope and acceptance criteria.*

| **Document control** | **Details** |
| --- | --- |
| Version | 1.0 (PRD aligned to product baseline v1.2) |
| Product | Study Haven |
| Status | Proposed — pre-development |
| Primary platform | Desktop web browser |

## 1. Product Overview

Study Haven is a cozy browser-based multiplayer virtual study environment combining productivity tools, ambient audio, social interaction, gamification, room customization, an autonomous virtual cat and a typing practice arena.

### 1.1 Product Vision

Make studying more enjoyable and sustainable by allowing users to enter a personalized virtual environment, focus independently or with friends, care for a virtual pet, practise typing and earn rewards for healthy, consistent progress.

### 1.2 Product Objectives

- Encourage consistent study habits through approachable productivity tools.

- Provide an immersive and relaxing virtual study environment.

- Enable friends to study together in shared rooms.

- Support time management through Pomodoro, countdown and stopwatch tools.

- Improve typing skills through structured practice and performance feedback.

- Increase engagement through an autonomous cat, daily quests and customization.

### 1.3 Target Users

- University and college students; high school students; examination candidates; remote workers and freelancers; people interested in productivity and cozy simulation games.

## 2. Functional Requirements

### 2.1 Authentication and profiles — Must have

- Register, log in, log out and reset password.

- Edit username, display name and avatar.

- View XP, coins, achievements and study statistics.

- Manage friend relationships.

### 2.2 3D study room — Must have

- Receive a personal room and saved room configuration.

- Move a character and change camera perspective.

- Interact with selected objects.

- Place, move and remove owned furniture.

- Change room themes, wallpapers and lighting.

### 2.3 Ambient sound mixer — Must have

- Play multiple ambient sources simultaneously.

- Control individual and master volume; mute sources.

- Select rain intensity from drizzle to downpour.

- Support snow, wind, thunderstorm, cat purring, boiling water, fireplace, ocean and other licensed ambience.

- Save and restore sound presets; loop audio smoothly.

- No preset plays automatically and there is no default preset: the user chooses what to hear, or uses shuffle play for a random mix.

### 2.4 Music player — Should have

- Provide built-in appropriately licensed Lofi playlists.

- Support official YouTube embedded playback where permitted.

- Support Spotify integration subject to Spotify policies and account requirements.

- Provide supported playback controls and a minimized player for the built-in Lofi playlists, with shuffle play.

- YouTube and Spotify open in a separate browser window (the real youtube.com / open.spotify.com home page, where the user signs in and plays their own things) from buttons in the Study Room. The window keeps playing while the in-game player is minimised and stops only when it is closed. While it is open, ambient sound and Lofi pause; when it is closed they continue.

### 2.5 Productivity timers — Must have

- Start, pause and reset Pomodoro, countdown and stopwatch tools.

- The stopwatch also has End: only ending a stopwatch records it as a completed session; Reset discards it.
- Resetting in the middle of a Pomodoro focus session saves the time already studied (as an unfinished focus session) and adds it to total study time. Breaks, the countdown and the stopwatch do not add to total study time.
- Tasks have an optional due date and, when a date is set, an optional due time.
- An account must verify its email address (link sent at registration, can be sent again) before it can log in.

- Customize focus, short-break and long-break durations, the total number of sessions, the number of sessions until a short break and the number of sessions until a long break.

- Automatically transition between configured Pomodoro phases.

- Notify users when sessions end and record completed sessions.

- Synchronize shared timers in multiplayer rooms.

### 2.6 Task management — Must have

- Create, edit, delete and complete personal tasks.

- Set descriptions, priorities and due dates.

- Create shared room tasks and assign members.

- Display task status and progress.

### 2.7 Multiplayer rooms — Should have

- Create public and private rooms.

- Join by invitation or room code.

- Display room participants and activity status.

- Synchronize shared timers and tasks.

- Provide room chat, host controls and leave-room actions.

### 2.8 Daily quests and rewards — Should have

- Generate daily quests and track progress.

- Grant XP and coins after server-side validation.

- Track achievements and study streaks.

- Reset quests using a defined server-side date and timezone policy.

### 2.9 Interactive virtual cat — MVP feature

- Move autonomously around valid room locations.

- Walk, sit, sleep, eat, drink, groom, stretch, scratch and play.

- Track hunger, thirst, energy, happiness and playfulness.

- Seek available food, water, resting areas and toys.

- Allow petting, feeding, watering and cat-wand play.

- Interact with cat tree and scratching post.

- Persist cat state and synchronize it in multiplayer.

- Do not punish users for being offline or taking breaks.

### 2.10 Typing Arena — MVP feature

- Support time, word, accuracy, sentence and paragraph practice. Custom-text practice is not included (decision: user, 2026-12-10).

- Time mode runs for a fixed 30 seconds; Word mode is a fixed text of 400 words; every mode uses consecutive sentences read as one paragraph. Accuracy mode uses the same text as Paragraph mode and is scored on accuracy (0–100%). Word mode is not offered for programming practice.

- Provide beginner, intermediate, advanced, expert and programming difficulty.

- Show live WPM, raw WPM, net WPM, CPM, accuracy and errors.

- Highlight correct and incorrect characters.

- Save typing history and personal bests.

- Support C++, Java, Python, JavaScript, SQL and HTML/CSS practice passages.

- Plan multiplayer typing races for a later release.

### 2.11 Customization — Post-MVP

- Provide furniture catalogue, inventory and room placement.

- Allow eligible furniture purchases with coins.

- Support pet appearance or breed options in a later release.

## 3. Non-Functional Requirements

| **Category** | **Requirement** |
| --- | --- |
| Performance | Target 60 FPS on suitable desktop hardware; optimize models, textures, audio and rendering workload. |
| Compatibility | Support modern desktop browsers; desktop-first layout. |
| Security | Hash passwords, validate inputs, enforce authorization and protect secrets. |
| Reliability | Persist user progress and recover from temporary network interruptions. |
| Scalability | Support multiple concurrent rooms and allow future capacity expansion. |
| Accessibility | Provide readable contrast, keyboard-accessible controls and reduced-motion settings. |
| Audio | Prevent clipping and abrupt volume changes; respect browser autoplay restrictions. |

## 4. MVP Scope

- Browser application, authentication and personal 3D study room.

- Basic character movement and room interactions.

- Interactive cat prototype with autonomous movement, basic needs, feeding, drinking, petting and wand play.

- Ambient sound mixer with rain intensity and at least five sound types.

- Pomodoro, countdown, stopwatch and personal task manager.

- Typing Arena with live WPM and accuracy, result history and basic modes.

- Persistent user settings and basic XP/daily quests.

## 5. Post-MVP Scope

- Multiplayer rooms, shared tasks and synchronized timers.

- Multiplayer cat interaction and typing races.

- External music integrations.

- Advanced achievements, furniture shop, multiple cat breeds and expanded customization.

## 6. Success Metrics

- Registration completion rate; daily and weekly active users; average focus-session duration; completed Pomodoro sessions; quest completion rate; retention; typing WPM and accuracy improvement; multiplayer participation.

## 7. MVP Acceptance Criteria

1. User can register and access a personal study room.

2. 3D room renders and character movement works.

3. Ambient audio controls work, including intensity and volume.

4. Pomodoro, countdown and stopwatch operate correctly.

5. Personal tasks can be created, updated and completed.

6. Cat performs basic autonomous behaviours and responds to interactions.

7. Typing Arena calculates WPM and accuracy correctly.

8. User settings and progress persist after logging out and returning.

9. Core functional and security tests pass.

### Addition (approved by the user): customizable character
Every account makes a character on first login (female or male, skin tone, hair, top, bottoms, shoes, optional hat or head decoration; all free). It can be edited later on the Customization page, and other players in a room see it.
