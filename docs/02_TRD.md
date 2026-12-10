# Technical Requirements Document (TRD)

*System architecture, engineering choices, integration and quality requirements.*

| **Document control** | **Details** |
| --- | --- |
| Version | 1.0 (PRD aligned to product baseline v1.2) |
| Product | Study Haven |
| Status | Proposed — pre-development |
| Primary platform | Desktop web browser |

## 1. Architecture

Use a modular client-server architecture. The browser client renders the game and manages interaction; the Java backend owns persistent and shared state. Start with a modular monolith rather than microservices.

## 2. Frontend Requirements

- React and TypeScript manage navigation, authentication, task UI, timers, sound mixer, Typing Arena and room interfaces.

- Three.js handles 3D rendering, camera, models, lighting, object interaction and animation playback.

- Use GLB/GLTF models and compressed textures where practical.

- Use progressive loading, optimized geometry, texture compression and reduced rendering when inactive.

- Provide a clear typed interface between UI, game runtime and backend services.

## 3. C++ and WebAssembly

- Use C++ for performance-sensitive simulation and selected game logic, not every UI feature.

- Compile with Emscripten to WebAssembly; use CMake for native and WebAssembly build configuration.

- Potential modules include cat simulation, navigation calculations and selected physics or game calculations.

- Define explicit input/output types, memory ownership, error handling, initialization and cleanup.

- Avoid excessive JavaScript/WebAssembly boundary calls.

## 4. Java Backend

Use Java with Spring Boot. Recommended dependencies include Spring Web, Spring Security, Spring Data JPA, Spring Validation, Spring WebSocket, PostgreSQL JDBC, Flyway, Actuator and JUnit 5.

- Manage accounts, profiles, friends, rooms, tasks, study sessions, shared timers, cat persistence, typing results, quests, rewards and furniture ownership.

- Use REST for ordinary CRUD and query operations.

- Use WebSocket for real-time room events and synchronized state.

## 5. Real-Time Communication

| **Event domain** | **Example events** |
| --- | --- |
| Room | ROOM_JOINED, ROOM_LEFT, ROOM_MEMBER_UPDATED |
| Player | PLAYER_MOVED, PLAYER_INTERACTION, PLAYER_STATUS_UPDATED |
| Cat | CAT_STATE_UPDATED, CAT_MOVEMENT_UPDATED, CAT_INTERACTION_STARTED, CAT_INTERACTION_ENDED |
| Timer | TIMER_STARTED, TIMER_PAUSED, TIMER_RESUMED, TIMER_COMPLETED |
| Task | TASK_CREATED, TASK_UPDATED, TASK_COMPLETED |
| Typing | TYPING_RACE_STARTED, TYPING_PROGRESS_UPDATED, TYPING_RACE_COMPLETED |

Authenticate WebSocket connections, validate room membership, throttle high-frequency events and use server-authoritative state for rewards, shared timers and competitive results. Clients may interpolate visual movement for responsiveness.

## 6. Audio Requirements

- Use the Web Audio API for simultaneous sound sources, individual and master volume, mute, loops, smooth transitions and presets.

- Rain intensity may use layered recordings or carefully designed audio sources.

- Audio playback must respect browser user-gesture requirements and licensing.

## 7. Timer Requirements

- Implement IDLE, RUNNING, PAUSED and COMPLETED states.

- Use timestamps to calculate remaining time rather than trusting browser intervals alone.

- Pomodoro settings, all chosen by the user: minutes per focus session, short-break minutes, long-break minutes, total number of sessions, sessions until a short break and sessions until a long break. Defaults: 25/5/15 minutes, 8 sessions, short break after every session, long break after every four (the long break wins when both apply). The timer finishes after the last session.

## 8. Typing Arena Requirements

- Implement input processing in TypeScript, including character comparison, backspace correction, highlighting, focus-loss handling and time expiry.

- Calculate raw WPM, net WPM, accuracy, CPM, correct and incorrect characters and consistency.

- Validate competitive results on the server; prevent duplicate submissions and manipulated timing.

## 9. Cat Simulation Requirements

- Use a finite state machine plus behaviour selection.

- States include IDLE, WALKING, SITTING, SLEEPING, EATING, DRINKING, GROOMING, STRETCHING, SCRATCHING, PLAYING, SEEKING_ATTENTION and BEING_PETTED.

- Choose behaviours using needs, available objects, environment and player interactions.

- Use navigation points or pathfinding, obstacle avoidance and animation transitions.

- Use controlled simulation updates and timestamps to avoid expensive continuous simulation while inactive.

- Keep shared cat state authoritative on the backend in multiplayer.

## 10. Security

- Use established password hashing and secure authentication/session handling.

- Enforce ownership and room-role authorization.

- Validate request payloads and sanitize user-generated content.

- Configure CORS narrowly and protect against common web vulnerabilities.

- Store credentials in environment variables or secret management; never commit secrets.

## 11. Deployment

| **Component** | **Platform** | **Responsibilities** |
| --- | --- | --- |
| Frontend | Netlify | Build and host frontend assets, HTTPS, CDN, GitHub deploys and previews. |
| Backend | Render (proposed) | Run persistent Java Spring Boot service and WebSocket endpoint. |
| Database | Managed PostgreSQL | Persistent relational data, backups and recovery. |
| Source | GitHub | Version history, branches, issues and CI workflows. |

## 12. Testing

- Unit tests for Java services, C++ simulation, timer and typing calculations.

- Integration tests for authentication, persistence, REST and WebSocket.

- Frontend tests for navigation, audio, timer, typing and 3D interactions.

- Performance tests for FPS, memory, loading, WebSocket volume and concurrent rooms.

## 13. Technical Acceptance

10. Frontend builds and deploys.

11. C++ WebAssembly module compiles and loads.

12. Three.js renders the room.

13. Spring Boot starts and connects to PostgreSQL.

14. Authentication and REST endpoints work.

15. Authorized WebSocket connections work.

16. Automated tests pass for core services.
