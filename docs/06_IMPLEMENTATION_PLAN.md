# Implementation Plan Documentation

*Development sequence, milestones, AI workflow, quality gates and deployment.*

| **Document control** | **Details** |
| --- | --- |
| Version | 1.0 (PRD aligned to product baseline v1.2) |
| Product | Study Haven |
| Status | Proposed — pre-development |
| Primary platform | Desktop web browser |

## 1. Delivery Strategy

Develop incrementally using an Agile-inspired workflow. Stabilize the single-player experience before implementing multiplayer. Keep modules testable and avoid implementing all features in one large change.

## 2. Environment Setup

| **Tool** | **Purpose** |
| --- | --- |
| Google Antigravity | Primary AI-assisted development workspace and workflow coordination. |
| Claude Code | Coding, debugging, refactoring, tests and documentation assistance. |
| Git and GitHub | Version control, issues, pull requests and collaboration. |
| Node.js and npm | Frontend tooling and dependency management. |
| Java JDK and Maven | Spring Boot backend build and execution. |
| C++ compiler, CMake and Emscripten | Native and WebAssembly builds. |
| PostgreSQL | Local or managed relational database. |
| Docker (optional) | Repeatable local development services. |

## 3. Repository Structure

study-haven/
  frontend/
    src/{app,components,pages,features,hooks,services,styles}/
    public/
  game-engine/
    cpp/{engine,cat-ai,simulation,navigation,bindings}/
    CMakeLists.txt
  backend/
    src/main/
    src/test/
    pom.xml
  database/migrations/
  assets/{models,textures,audio,fonts}/
  docs/
    01_PRD.md
    02_TRD.md
    03_APP_FLOW.md
    04_DESIGN_BRIEF.md
    05_BACKEND_SCHEMA.md
    06_IMPLEMENTATION_PLAN.md
  .github/workflows/
  README.md
  .gitignore

## 4. Development Phases and Deliverables

| **Phase** | **Main tasks** | **Deliverable** |
| --- | --- | --- |
| 1. Project foundation | Create repository; initialize React/TypeScript, Spring Boot, C++/CMake/Emscripten and PostgreSQL; establish environment variables and initial Netlify/Render deployments. | Running frontend, backend, database connection and a minimal WASM test module. |
| 2. UI foundation | Build application layout, navigation, dashboard, authentication screens, reusable components, theme and routing. | Navigable application shell aligned with design brief. |
| 3. 3D study environment | Initialize Three.js; build room, camera, player model, movement, collision, furniture, interactions and lighting. | Playable single-player room. |
| 4. Interactive cat | Import cat model; create animations, finite state machine, navigation, needs, feeding, drinking, petting, wand and cat-tree interactions; persist state. | Autonomous cat prototype with basic needs and interactions. |
| 5. Audio and music | Build Web Audio service, sound layers, rain intensity, volume controls, presets and built-in licensed Lofi; investigate official external integrations. | Working sound mixer and music integration prototype. |
| 6. Productivity | Implement timer state machine, Pomodoro, breaks, countdown, stopwatch, task CRUD and study history. | Working productivity suite. |
| 7. Typing Arena | Build input engine, modes, passage catalogue, difficulty, programming practice, WPM/accuracy/CPM, results and history. | Working typing practice module. |
| 8. Backend integration | Implement authentication, profiles, settings, repositories, services, REST APIs, validation and authorization. | Persistent accounts and core data. |
| 9. Multiplayer | Implement friends, room creation/joining, WebSocket, player updates, shared timers/tasks, chat, cat synchronization and recovery. | Multiplayer study rooms. |
| 10. Gamification | Implement XP, coins, quests, achievements, streaks, inventory, furniture purchases and room customization. | Progression and customization systems. |
| 11. Testing and release | Run unit, integration, browser, security and performance tests; optimize; verify backups and deployments. | Release candidate and production deployment. |

## 5. Schedule Estimate

| **Phase group** | **Estimated duration** |
| --- | --- |
| Foundation and UI | 2 weeks |
| 3D environment and cat | 4–5 weeks |
| Audio and productivity | 2–3 weeks |
| Typing Arena | 1–2 weeks |
| Backend integration | 2 weeks |
| Multiplayer | 3–4 weeks |
| Gamification | 1–2 weeks |
| Testing and optimization | 2 weeks |

Indicative total: approximately 17–22 weeks with some parallel work. A solo beginner may take longer. This is a planning estimate, not a delivery commitment.

## 6. Sprint Workflow

76. Select a small feature and define its acceptance criteria.

77. Review relevant PRD and TRD requirements.

78. Check dependencies and database/API impacts.

79. Create a GitHub issue and assign one implementation owner.

80. Ask Claude Code or Antigravity to implement the scoped change.

81. Review code and generated tests.

82. Run tests and verify behaviour locally.

83. Commit changes with a descriptive message.

84. Update documentation and close the issue only when acceptance criteria pass.

## 7. Git Workflow

- main: stable release branch.

- develop: integration branch if needed.

- feature/*: scoped feature work.

- fix/*: bug fixes.

- Use pull requests for review and test evidence.

- Example commits: feat: add pomodoro timer; feat: implement cat state machine; fix: restore timer after tab inactivity; test: add WPM calculation tests; docs: update backend schema.

## 8. AI Agent Working Rules

- Treat the six project documents as the source of truth; identify conflicts before coding.

- Implement one module or small vertical slice at a time.

- Assign one agent as the owner of a feature; do not let both agents edit the same files concurrently.

- Review generated code; compilation alone does not mean the feature is complete.

- Do not add dependencies without a clear reason.

- Keep secrets out of source control.

- Write or update tests for important logic.

- Update documentation when architecture or requirements change.

- Ask for clarification rather than inventing product behaviour when requirements are ambiguous.

## 9. Deployment Strategy

| **Environment** | **Frontend** | **Backend** | **Database** |
| --- | --- | --- | --- |
| Local | Local development server | Local Spring Boot | Local PostgreSQL or development DB |
| Staging | Netlify deploy preview/staging site | Staging Render service | Staging PostgreSQL |
| Production | Netlify production site | Production Render service | Managed production PostgreSQL |

## 10. Risk Management

| **Risk** | **Mitigation** |
| --- | --- |
| C++/WASM integration complexity | Start with isolated modules and a narrow typed interface. |
| 3D performance issues | Profile early; optimize models, textures, lighting and update loops. |
| Multiplayer complexity | Build server-authoritative room state and test small rooms first. |
| AI code conflicts | Assign clear file/module ownership and review pull requests. |
| Database changes | Use reviewed Flyway migrations and backups. |
| External music restrictions | Use official embeds/APIs and verify platform terms. |
| Scope expansion | Protect MVP scope and move nonessential features to later releases. |
| Operational cost | Begin with small deployment resources and monitor usage. |

## 11. Definition of Done

85. Requirements and acceptance criteria are met.

86. Code follows project conventions.

87. Relevant automated tests pass.

88. Errors and edge cases are handled.

89. Existing functionality is not broken.

90. Documentation is updated.

91. Code is reviewed and committed.

92. Feature works in the intended environment.

## 12. MVP Release Checklist

- Browser application and personal 3D room.

- Character movement and basic object interactions.

- Interactive cat: autonomous movement, eating, drinking, sleeping, petting and wand play.

- Ambient sound mixer with rain intensity and at least five sound types.

- Pomodoro, countdown, stopwatch and personal tasks.

- Typing Arena with live WPM and accuracy.

- User registration, login and persistent settings.

- Basic daily quests and XP.

- Core tests pass; no known critical security issue; deployment and backup procedures verified.

# Project Governance and Change Control

These documents are the initial baseline for Study Haven. They are expected to evolve as prototypes reveal technical constraints and user testing provides feedback.

## Change procedure

93. Record the proposed change and its reason.

94. Identify affected requirements, architecture, database, flows and design.

95. Assess scope, risk, dependencies and implementation impact.

96. Approve or defer the change.

97. Update the relevant document version and change history.

98. Create implementation issues and acceptance criteria.

## Open decisions to resolve before production

- Whether the first release is strictly desktop browser or includes tablet support.

- Whether each user has one cat or can adopt multiple cats.

- Whether cats are owned by users and can visit rooms, or are permanently attached to a room.

- Exact room capacity and public-room moderation rules.

- Authentication method and email verification provider.

- Final hosting plan, database provider, budget and backup retention.

- Music integration scope after reviewing current YouTube and Spotify requirements.

- Final audio and 3D asset licensing.

| **Implementation principle  **Build a reliable single-player study experience first. Add multiplayer only after the room, cat, audio and productivity systems have clear interfaces, persistence rules and tests. |
| --- |

Study Haven • Version 1.2 • Working specification
