# Study Haven

A cozy multiplayer productivity and study simulation game (browser, desktop-first).
Source of truth: the six documents in [`docs/`](docs/). This repository is the **Phase 1: Project foundation** deliverable.

| Layer | Technology |
| --- | --- |
| Game logic | C++ → WebAssembly (Emscripten, CMake) |
| Frontend | React + TypeScript (Vite), hosted on Netlify |
| Backend | Java 21 + Spring Boot, hosted on Render |
| Database | PostgreSQL + Flyway migrations |

## Run locally

1. `cp .env.example .env` and set `DB_PASSWORD`.
2. Database: `docker compose up -d db` (or use a local PostgreSQL with the same settings).
3. Backend: `cd backend && mvn spring-boot:run` (needs the `DB_*` variables exported) → http://localhost:8080/api/v1/health
4. Frontend: `cd frontend && npm install && npm run dev` → http://localhost:5173
5. WebAssembly (optional until Phase 4): install the Emscripten SDK, then `cd frontend && npm run build:wasm`.
   Native C++ tests: `cmake -S game-engine -B game-engine/build && cmake --build game-engine/build && ctest --test-dir game-engine/build`.

The application shell (Phase 2) is at http://localhost:5173. Sign-in is a placeholder until Phase 8; the foundation checks (backend, database, WASM) are at `/status`.

## Deploy

- **Netlify**: connect the repo; settings come from `netlify.toml`. Set `VITE_API_BASE_URL` to the Render service URL.
- **Render**: create a Blueprint from `render.yaml` (Docker web service + PostgreSQL). Set `CORS_ALLOWED_ORIGINS` to the Netlify site URL.

## Next
Phase 4: interactive cat (model, animations, finite state machine, navigation, needs, feeding, drinking, petting, wand, cat tree, persistence).
