# Connect Civi

Global directory, ranking index, interactive map, 3D structural studio, and AI engineering assistant for verified civil and structural engineers.

## Local Development

**Prerequisites:** Node.js and Docker Desktop (for local PostgreSQL).

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment:**
   Copy `.env.example` to `.env` (already gitignored) and configure:
   ```env
   APP_URL="http://localhost:3000"

   # Local Docker PostgreSQL (compose.dev.yml uses host port 5433)
   SQL_HOST=localhost
   SQL_PORT=5433
   SQL_USER=postgres
   SQL_PASSWORD=connect_civi_local_dev
   SQL_DB_NAME=connect_civi
   SQL_ADMIN_USER=postgres
   SQL_ADMIN_PASSWORD=connect_civi_local_dev

   # Optional: enables AI Studio (/assistant and floating chatbot)
   GEMINI_API_KEY="your-gemini-api-key"

   # Optional: switches Global Map from free OpenStreetMap/Leaflet to Google Maps
   VITE_GOOGLE_MAPS_API_KEY=""
   ```

3. **Start PostgreSQL, push schema, and seed demo data:**
   ```bash
   npm run db:up
   npm run db:push
   npm run seed
   ```

4. **Start the dev server:**
   ```bash
   npm run dev
   ```
   Open **http://localhost:3000** in your browser.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Express + Vite dev server on `http://localhost:3000` |
| `npm run build` | Build production frontend into `dist/` (with Rolldown vendor splitting) |
| `npm run lint` | Run TypeScript type check (`tsc --noEmit`) |
| `npm test` | Run all unit tests in `src/lib/*.test.ts` |
| `npm run db:up` | Start local PostgreSQL 17 container (`compose.dev.yml`, port `5433`) |
| `npm run db:push` | Push Drizzle schema to PostgreSQL |
| `npm run seed` | Seed demo countries, cities, engineers, projects, and rankings |

## Key Features

- **3D Structural Studio (`/studio`) & Homepage Plinth:** Interactive Three.js assemblies with exploded views, part inspection, camera presets, **Studio / Daylight / Blueprint** lighting moods, and optional turntable auto-orbit (`prefers-reduced-motion` and tab-visibility aware).
- **Global Map (`/map`):** Uses Google Maps when a real `VITE_GOOGLE_MAPS_API_KEY` is configured and automatically falls back to free OpenStreetMap via Leaflet otherwise.
- **Verified Directory & Rankings (`/browse`, `/rankings`):** Bayesian ranking score across city, region, country, and world scopes backed by PostgreSQL + Drizzle ORM.
- **AI Studio (`/assistant`):** Grounded engineering assistant powered by Gemini when `GEMINI_API_KEY` is set.
