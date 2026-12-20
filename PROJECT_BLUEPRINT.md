# Civil Engineer Directory — Complete Architecture Blueprint & AI Replication Guide

**Application Name:** Civil Engineer Directory  
**Version / Snapshot Date:** December 9, 2026  
**Stack:** Full-Stack TypeScript (React 19 + Vite 8 + Express 4 + PostgreSQL + Drizzle ORM + Firebase Auth + Google Maps Platform + Three.js + Google Gemini `@google/genai` + Motion)

---

## 1. Executive Summary

**Civil Engineer Directory** is a full-stack marketplace and verified practitioner registry for discovering, inspecting, comparing, reviewing, and hiring licensed civil and structural engineers worldwide.

Unlike static directories, this platform combines:
- **Verified Registry & Publishing Gate:** Engineers must verify their email, submit a license credential for admin approval, and publish either **>= 1 approved built structure** or **>= 5 residential home design sample plans** before appearing publicly.
- **Bayesian Ranking & Multi-Scope Leaderboards:** Automatic score calculation and dense rankings across **City**, **State/Region**, **Country**, and **World** scopes.
- **Interactive 3D Structural Studio (Three.js):** 18 civil/structural assemblies (bridges, towers, geotechnical foundations, water facilities, and residential concepts) with real-time orbit/zoom, exploded assembly views, layer isolation, material finishes, camera presets, and live structural load calculations.
- **Selectable Project Workflow:** Clients can select a specific portfolio project (`?project=...`) on an engineer's profile to either open it in the 3D Studio, target a verified client review directly at that project, or pre-fill a hire request referencing that project.
- **Global Maps & Permitting Context:** Interactive Google Maps (`@vis.gl/react-google-maps`) with geocoding cache and reverse/forward Nominatim fallback for global pins and per-project mini-maps.
- **Engineering AI & Concept Studio + Floating Chatbot:** Multimodal `@google/genai` assistant featuring SSE token streaming, PDF/image/CSV/Markdown/JSON file attachments, live directory & 3D assembly context injection, Google Search & Maps grounding, 9 response languages, voice dictation/read-aloud, Markdown transcript export, and architectural image generation/editing (`gemini-nano-banana-2.1`).
- **Editorial Architectural UI & Motion Choreography:** Warm parchment palette, Fraunces + Plus Jakarta Sans + JetBrains Mono typography, tactile `motion/react` transitions, sliding `layoutId` indicators, eased registry counters, and shimmer loading skeletons.

---

## 2. Tech Stack & Dependencies

### Runtime & Framework (`package.json`)
- **Frontend:** `react` `^19.0.1`, `react-dom` `^19.0.1`, `vite` `^8.3.0`, `@vitejs/plugin-react` `^6.1.1`
- **Styling & Icons & Animation:** `tailwindcss` `^4.3.3` (`@tailwindcss/vite`), `lucide-react` `^0.546.0`, `motion` `^12.23.24`
- **3D Rendering:** `three` `^0.187.0` (`@types/three` `^0.187.0`)
- **Maps:** `@vis.gl/react-google-maps` `^1.10.2` (plus `leaflet` / `react-leaflet` packages installed)
- **Backend Server:** `express` `^4.21.2`, `tsx` `^4.21.0`, `dotenv` `^17.2.3`, `multer` `^2.5.0`, `sharp` `^0.35.5`, `nodemailer` `^10.6.1`
- **Database & ORM:** `pg` `^8.23.1`, `drizzle-orm` `^0.45.4`, `drizzle-kit` `^0.31.11`
- **Authentication & Validation:** `argon2` `^0.45.2`, `firebase` `^13.4.0`, `firebase-admin` `^14.5.1`, `zod` `^4.6.7`
- **AI SDK:** `@google/genai` `^3.6.1`

### NPM Scripts
| Script | Command | Purpose |
| :--- | :--- | :--- |
| `dev` | `tsx server.ts` | Runs Express API + Vite middleware on port `3000` |
| `build` | `vite build` | Compiles production frontend bundle into `dist/` |
| `start` | `node server.ts` | Starts production server serving `/api/*` + `dist/` |
| `lint` | `tsc --noEmit` | Full TypeScript static verification |
| `test` | `tsx --test src/lib/domain.test.ts` (run all via `tsx --test src/lib/*.test.ts`) | Executes 35 pure-logic unit tests |
| `seed` | `tsx scripts/seed.ts` | Manually seeds initial countries, regions, cities, and 20 engineers |
| `nightly` | `tsx scripts/nightly.ts` | Expires stale pending hire requests and recalculates scores/rankings |

### Required Environment Variables (`.env.example`)
| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `PORT` | Optional (`3000`) | HTTP server listening port (`0.0.0.0:3000`) |
| `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` | Yes (PostgreSQL) | Cloud SQL / Postgres connection credentials (`pg.Pool`) |
| `GEMINI_API_KEY` | Yes (for AI Studio) | Server-side `@google/genai` key (never exposed to browser) |
| `VITE_GOOGLE_MAPS_API_KEY` / `GOOGLE_MAPS_API_KEY` | Optional (for Google Maps) | Returned by `/api/maps-config` and read by `MapsKeyProvider` |
| `SESSION_SECRET` | Recommended | HMAC-SHA256 signing secret for `local.*` session tokens (ephemeral fallback if unset) |
| `APP_URL` | Recommended | Canonical origin used in email verification and password reset links |
| `ADMIN_BOOTSTRAP_PASSCODE` | Optional | Protects initial Admin claim on `/admin/setup` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Optional | Transactional emails (prints preview links to console in dev when omitted) |

---

## 3. Design System & Motion Language (`src/index.css` & `index.html`)

### Visual Tokens (`@theme`)
- **Background (`--color-bg`):** `#FAF9F6` (warm architectural parchment)
- **Surface (`--color-surface`):** `#FFFFFF`
- **Primary Ink (`--color-text`):** `#0F172A`
- **Secondary Ink (`--color-text-2`):** `#475569`
- **Borders & Dividers:** `--color-border: #E2E0D8`, `--color-border-hover: #94A3B8`, `--color-divider: #E7E5DE`
- **Primary Accent (Terracotta):** `--color-accent: #B83B0A`, `--color-accent-hover: #922D06`, `--color-accent-tint: #FDF4EE`
- **Status Colors:** `--color-success: #15803D`, `--color-warning: #B45309`, `--color-danger: #B91C1C`

### Typography (`index.html`)
- **Display (`font-display`):** `Fraunces` (`letter-spacing: -0.02em`, `text-wrap: balance`)
- **Body (`font-sans`):** `Plus Jakarta Sans` (`15px` base, `1.55` line-height)
- **Tabular Data / Codes (`font-mono-tabular`):** `JetBrains Mono` (`font-variant-numeric: tabular-nums`)

### Motion & Micro-Interaction Rules (`src/App.tsx`, `src/index.css`, `UiPrimitives.tsx`)
- Global `<MotionConfig reducedMotion="user">` wraps the entire application in `src/App.tsx`.
- CSS `@media (prefers-reduced-motion: reduce)` disables `.directory-card`, `.interactive-card`, `.image-zoom`, and `.skeleton-shimmer` animations.
- **Tactile Card Lift:** `.directory-card` & `.interactive-card` elevate `translateY(-2px)` on hover (`200ms cubic-bezier(0.22, 1, 0.36, 1)`) and compress `scale(0.995)` on active press.
- **Buttons (`PrimaryButton`, `SecondaryButton`):** `active:scale-[0.98] transition-all duration-150`.
- **Header Scroll Hairline (`Layout.tsx`):** `useScroll()` + `useSpring()` drives a `2px` terracotta progress bar along the bottom edge of the sticky header.
- **Sliding Shared Layout Highlights (`layoutId`):**
  - Desktop nav active underline: `layoutId="nav-active-bar"`
  - Home country filter tab highlight: `layoutId="home-country-active"`
  - Rankings scope selector highlight: `layoutId="rankings-scope-active"`
  - Engineer profile tab highlight (`Portfolio` / `Reviews` / `About & Location`): `layoutId="profile-tab-active"`
- **Counters & Skeletons (`UiPrimitives.tsx`):**
  - `AnimatedCounter` interpolates `0 -> value` over `520ms` using `easeOutCubic` (`Math.max(0, Math.min(1, ...))` clamped so initial vsync frames never render negative values).
  - `DirectoryGridSkeleton` renders a 6-card warm shimmer grid while async directory lists load.
- **Route & Tab Transitions:** Immediate upward entrance (`opacity: 0 -> 1`, `y: 6 -> 0`, `180ms`) without blocking `mode="wait"` white flashes between route/tab swaps.

---

## 4. Complete Codebase Directory & File Inventory

```text
/
├── server.ts                        # Express server + Vite dev middleware + static SPA fallback
├── index.html                       # Google Fonts (Fraunces, Plus Jakarta Sans, JetBrains Mono) + SEO meta
├── package.json                     # Dependencies & scripts
├── metadata.json                    # App name, description, MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API
├── firebase-applet-config.json      # Firebase client configuration (projectId, apiKey, authDomain)
├── .env.example                     # Documented environment variable template
├── scripts/
│   ├── seed.ts                      # Standalone DB seed runner
│   ├── create-admin.ts              # CLI helper to provision/promote an ADMIN user
│   └── nightly.ts                   # Scheduled maintenance (expires old requests + recalculates rankings)
├── django_export/                   # Optional reference Django template & SQLite/Python companion export
└── src/
    ├── main.tsx                     # React root mount
    ├── App.tsx                      # MotionConfig, AuthProvider, MapsKeyProvider, RouterProvider, route switch
    ├── index.css                    # Tailwind CSS v4 @theme tokens, cards, skeletons, responsive tables
    ├── assets/images/               # Local bundled architectural photos & practitioner portraits
    ├── data/
    │   └── engineers.ts             # Default 10-engineer Indian CSV/JSON reference dataset (`INITIAL_ENGINEERS`)
    ├── context/
    │   ├── AuthContext.tsx          # Persisted `localStorage` (`se_session_token`) + Bearer `apiFetch` + Firebase Google login
    │   ├── MapsKeyContext.tsx       # Fetches `/api/maps-config` + initializes `@vis.gl/react-google-maps` APIProvider
    │   └── RouterContext.tsx        # Client-side History API router (`AppLink`, `useRouter`, `navigate(to, replace)`)
    ├── db/
    │   ├── index.ts                 # Singleton `pg.Pool` + Drizzle instance with idle-disconnect resilience
    │   ├── schema.ts                # All 15 PostgreSQL tables, 8 enums, unique indexes, and Drizzle relations
    │   └── drizzle.config.ts        # Drizzle Kit configuration
    ├── three/
    │   ├── models.ts                # Procedural Three.js geometry builders for all 18 structural assemblies
    │   ├── materials.ts             # Architectural concrete, weathered steel, warm timber material presets
    │   └── StructuralViewport.tsx   # Interactive WebGL Three.js canvas with OrbitControls, presets, explode, layers
    ├── lib/
    │   ├── domain.ts                # Core business rules (publishing gate, Bayesian score, rankings, state machine, dHash)
    │   ├── domain.test.ts           # Unit tests for publishing gate, rankings, password checks, hire lifecycle, dHash
    │   ├── studio3d.ts              # Catalog of 18 structures (`STRUCTURE_SPECS`), categories, parts, camera presets, load calcs
    │   ├── studio3d.test.ts         # Validates all 18 structures + structural load metrics
    │   ├── ai-helpers.ts            # Gemini model definitions (`ALLOWED_CHAT_MODELS`), grounding extractor, error formatter
    │   ├── chat-attachments.ts      # File validation (5MB, max 4), MIME detection, Markdown transcript export, 9 languages
    │   ├── chat-attachments.test.ts # Unit tests for attachments, MIME inference, Markdown parser, transcript builder
    │   ├── csvDirectory.ts          # RFC-4180 CSV & JSON import/export parser/serializer + filter/sort helpers
    │   ├── csvDirectory.test.ts     # Unit tests for CSV/JSON parsing and filtering
    │   ├── engineerSearch.ts        # Client-side quick search & chip filtering (`verifiedOnly`, `topRankedOnly`, `with3dModelOnly`)
    │   ├── engineerSearch.test.ts   # Unit tests for multi-word search, ID matching, specialty, and chip filtering
    │   ├── projectMap.ts            # Project coordinate fallback resolution, hemisphere formatting, Global Map URL builder
    │   ├── projectMap.test.ts       # Unit tests for coordinate helpers
    │   ├── reviews.ts               # Rating distribution summary + client review draft validation
    │   ├── reviews.test.ts          # Unit tests for review validation & breakdown
    │   ├── auth-server.ts           # Argon2id hashing, HMAC-SHA256 `local.*` tokens, Firebase ID token verification, middleware
    │   ├── validators.ts            # Zod request validation schemas
    │   ├── media.ts                 # Sharp image pipeline (resize/strip EXIF/dHash) + local storage (`storage/`)
    │   ├── email.ts                 # Nodemailer SMTP sender with dev console link logging
    │   ├── gemini.ts                # Singleton `@google/genai` client factory
    │   ├── recalculate.ts           # DB recalculation of `isPublished`, `score`, `rank_*`, and `auditLogs` writer
    │   └── seed.ts                  # Auto-seeding of countries, regions, cities, 20 engineers, projects, hire requests, reviews
    ├── routes/
    │   ├── auth.ts                  # `/api/auth/*` (signup, login, firebase, demo-client-login, verify, reset, admin-bootstrap)
    │   ├── public.ts                # `/api/*` (locations, home, browse, rankings, engineer profile, reviews, geocode, media, 3D)
    │   ├── account.ts               # `/api/account/*` (avatar upload, client profile, engineer profile/license/projects CRUD)
    │   ├── requests.ts              # `/api/requests/*` (create hire request, transitions, messaging, reviews, replies, reports)
    │   ├── admin.ts                 # `/api/admin/*` (license queue, approve/reject/suspend, project/review moderation, CSV import, audit)
    │   └── ai.ts                    # `/api/ai/*` (chat, SSE streaming chat, search grounding, maps grounding, image generation)
    ├── components/
    │   ├── Layout.tsx               # Sticky header, scroll progress bar, desktop/mobile nav, email verification banner, footer
    │   ├── UiPrimitives.tsx         # Buttons, Inputs, Avatars, Badges, AnimatedCounter, DirectoryGridSkeleton
    │   ├── EngineerSearchBar.tsx    # Directory search input + quick filter triggers
    │   ├── EngineerMap.tsx          # Google Maps wrapper with bounds fitting, custom terracotta pins, InfoWindows
    │   ├── Project3DViewer.tsx      # Embedded 3D viewport widget used inside profiles and project detail pages
    │   ├── EngineerReviewModule.tsx # Verified review breakdown, project-targeted review submission, and review cards
    │   ├── EngineeringChatPanel.tsx # Full multimodal AI chat UI (streaming, files, context picker, voice, languages, export)
    │   ├── FloatingChatbot.tsx      # Persistent site-wide floating "Ask Engineer AI" drawer
    │   └── MarkdownContent.tsx      # Safe block/inline Markdown renderer (headings, lists, tables, code blocks, links)
    └── pages/
        ├── HomePage.tsx             # Hero monograph, animated stats, 3D showcase, location filter, country tabs, top 5 preview
        ├── BrowsePage.tsx           # Full filterable directory with quick filter chips (`Verified`, `Top ranked`, `3D models`)
        ├── MapPage.tsx              # Global interactive map synced with specialty/location filters and engineer drawer
        ├── RankingsPage.tsx         # Multi-scope leaderboard (`City`, `Region`, `Country`, `World`) with rank movement deltas
        ├── Studio3DPage.tsx         # Full-screen 3D engineering laboratory with 18 structures + structural load panel
        ├── AssistantPage.tsx        # Dedicated Engineering AI & Concept Studio (Chat + Search/Maps Grounding + Image Generator)
        ├── EngineerProfilePage.tsx  # Profile header, sliding tabs, `Selected Project Reference` bar, inline 3D/Maps + `ProjectDetailPage`
        ├── AuthPages.tsx            # Login, Signup, Demo logins, VerifyEmail, ResetPassword, AdminSetup, Terms/Privacy
        ├── AccountPages.tsx         # Client account settings + Engineer profile, verification upload, and project CRUD forms
        ├── RequestsPages.tsx        # Hire form (`HireEngineerPage`), Inbox (`RequestsListPage`), Workspace (`RequestDetailPage`)
        └── AdminPages.tsx           # Admin verification queue, document inspector, project/review moderation, audit log, CSV import
```

---

## 5. Database Schema (`src/db/schema.ts`)

PostgreSQL via Drizzle ORM (`src/db/index.ts`). Uses singleton `pg.Pool` (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`).

### Enums
1. `user_role`: `'CLIENT' | 'ENGINEER' | 'ADMIN'`
2. `email_token_purpose`: `'VERIFY_EMAIL' | 'RESET_PASSWORD'`
3. `specialty`: `'RESIDENTIAL' | 'COMMERCIAL' | 'STRUCTURAL' | 'ROADS' | 'WATER'`
4. `verification_status`: `'NOT_SUBMITTED' | 'PENDING' | 'VERIFIED' | 'REJECTED' | 'SUSPENDED'`
5. `project_kind`: `'BUILT' | 'SAMPLE_PLAN'`
6. `approval_status`: `'PENDING' | 'APPROVED' | 'REJECTED'`
7. `hire_request_status`: `'PENDING' | 'ACCEPTED' | 'DECLINED' | 'WITHDRAWN' | 'EXPIRED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'`
8. `review_visibility`: `'VISIBLE' | 'HIDDEN'`
9. `review_report_status`: `'OPEN' | 'DISMISSED' | 'ACTIONED'`

### Tables (15 Tables)
1. **`users`**: `id`, `uid` (unique), `email` (unique), `passwordHash`, `role`, `fullName`, `phone`, `avatarUrl`, `termsAcceptedAt`, `emailVerifiedAt`, `failedLoginCount`, `lockedUntil`, `suspendedAt`, `deletedAt`, `isDemo`, timestamps.
2. **`email_tokens`**: `id`, `userId -> users.id`, `purpose`, `tokenHash` (unique), `expiresAt`, `usedAt`.
3. **`countries`**: `id`, `name`, `isoCode` (unique), `slug` (unique).
4. **`regions`**: `id`, `countryId -> countries.id`, `name`, `slug` (unique index on `(countryId, slug)`).
5. **`cities`**: `id`, `regionId -> regions.id`, `name`, `slug`, `latitude`, `longitude` (unique index on `(regionId, slug)`).
6. **`engineer_profiles`**: `id`, `userId -> users.id` (unique), `slug` (unique), `engineerCode`, `headline`, `bio`, `yearsExperience`, `specialties` (`text[]`), `primaryCityId -> cities.id`, `publicLatitude`, `publicLongitude`, `licenseNumber` (unique), `licenseAuthority`, `licenseRegionId -> regions.id`, `licenseExpiresAt`, `verificationStatus`, `verificationRejectReason`, `verifiedAt`, `isPublished`, `score` (`numeric(6,1)`), `scoreYesterday`, `rankCity`, `rankRegion`, `rankCountry`, `rankWorld`, `isDemo`.
7. **`engineer_service_cities`**: composite PK `(engineerId, cityId)`.
8. **`license_documents`**: `id`, `engineerId`, `storageKey`, `mimeType`, `originalFileName`, `sizeBytes`, `uploadedAt`. (Stored privately under `storage/licenses/` — served only to authenticated `ADMIN` users).
9. **`projects`**: `id`, `engineerId`, `kind` (`BUILT | SAMPLE_PLAN`), `title`, `description`, `projectType` (`specialty`), `year`, `cityId`, `model3dType`, `approvalStatus`, `rejectReason`, `flags` (`text[]`), `approvedAt`, `deletedAt`, `isDemo`.
10. **`project_photos`**: `id`, `projectId`, `storageKey`, `width`, `height`, `dHash` (16-char perceptual diff hash for duplicate detection), `sortOrder`.
11. **`hire_requests`**: `id`, `clientId`, `engineerId`, `projectType`, `cityId`, `propertyAddress`, `budgetMin`, `budgetMax`, `desiredStartDate`, `description`, `status`, `statusReason`, `expiresAt` (+14 days), `acceptedAt`, `completedAt`, `clientConfirmedCompletion`, `engineerConfirmedCompletion`, `isDemo`.
12. **`messages`**: `id`, `requestId -> hireRequests.id`, `senderId -> users.id`, `body`, `createdAt`.
13. **`reviews`**: `id`, `requestId -> hireRequests.id` (unique), `clientId`, `engineerId`, `rating` (1–5), `text`, `visibility` (`VISIBLE | HIDDEN`), `hiddenReason`, `isDemo`.
14. **`review_replies`**: `id`, `reviewId` (unique), `engineerId`, `text`.
15. **`review_reports`**: `id`, `reviewId`, `reporterId`, `reason`, `status` (unique on `(reviewId, reporterId)`).
16. **`geocode_cache`**: `id`, `queryKey` (unique), `latitude`, `longitude`, `displayName`.
17. **`audit_logs`**: `id`, `actorId`, `action`, `targetType`, `targetId`, `reason`, `details` (`jsonb`).

*(Note: 17 tables total including lookup, caching, and audit tables.)*

---

## 6. Complete Backend API Reference (`server.ts` -> `src/routes/*`)

### Public & Directory Routes (`src/routes/public.ts` mounted at `/api`)
| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `GET /api/maps-config` | Public | Returns `{ apiKey }` from `VITE_GOOGLE_MAPS_API_KEY` or `GOOGLE_MAPS_API_KEY` |
| `GET /api/locations` | Public | Returns seeded/live countries, regions, and cities with published engineer counts |
| `GET /api/home` | Public | Returns locations + `topFive`, `featuredEngineers` (all published), `totalEngineers` |
| `GET /api/browse` | Public | Filters by `country`, `region`, `city`, `specialty`, and multi-word `q` query; returns filtered engineers + location counts |
| `GET /api/rankings` | Optional | Returns published leaderboard sorted by `rankWorld` / `rankCountry` / `rankRegion` / `rankCity` with optional filters & `viewerRank` |
| `GET /api/engineers/:slug` | Optional | Full engineer profile, approved portfolio projects + photos, visible reviews + replies, `reviewEligibility`, and service cities |
| `POST /api/engineers/:slug/reviews` | `CLIENT` | Allows an authenticated client to submit a star rating & project-referenced review (updates score & rankings immediately) |
| `GET /api/engineers/:slug/projects/:projectId` | Public | Single project detail with all photos, 3D model ID, and site coordinates |
| `GET /api/geocode?q=...` | Public | Looks up cached coordinates in `geocode_cache` or falls back to rate-limited OpenStreetMap Nominatim (1 req/sec) |
| `GET /api/media/projects/:filename` | Public | Safely serves local processed project images from storage |
| `GET /api/media/avatars/:filename` | Public | Safely serves local processed avatar images from storage |
| `GET /api/studio-models` | Public | Returns the 18 3D structure specifications + live published engineer mapping |

### Authentication Routes (`src/routes/auth.ts` mounted at `/api/auth`)
| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `GET /api/auth/me` | Required | Returns current user + `engineerSlug` if engineer |
| `POST /api/auth/signup` | Public | Creates `CLIENT` or `ENGINEER` user with Argon2id hash, creates empty engineer profile if applicable, sends verification token |
| `POST /api/auth/login` | Public | Email + password login with 5-attempt / 15-minute account lockout protection; returns signed `local.*` token |
| `POST /api/auth/firebase` | Public | Verifies Firebase ID token (`firebase-admin`) and upserts local Postgres user |
| `POST /api/auth/demo-client-login` | Public | One-click demo login as Claire Morgan (`CLIENT`) for testing reviews/hiring |
| `POST /api/auth/resend-verification` | Required | Re-issues 24-hour SHA-256 verification token |
| `POST /api/auth/verify-email` | Public | Consumes verification token and sets `emailVerifiedAt` |
| `POST /api/auth/reset-password/request` | Public | Issues 1-hour password reset token |
| `POST /api/auth/reset-password/confirm` | Public | Resets password after checking password strength & token validity |
| `GET /api/auth/admin-bootstrap-status` | Public | Checks whether an `ADMIN` account exists and if passcode is required |
| `POST /api/auth/admin-bootstrap` | Public | Bootstraps initial `ADMIN` account |

### Account & Portfolio Routes (`src/routes/account.ts` mounted at `/api/account`)
| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `POST /api/account/avatar` | Required | Multipart upload -> Sharp resize/strip EXIF -> updates `users.avatarUrl` |
| `PATCH /api/account/client` | `CLIENT` | Updates client full name, phone, avatar URL |
| `DELETE /api/account/client` | `CLIENT` | Soft-deletes client account (`deletedAt`) + audit log |
| `GET /api/account/engineer/profile` | `ENGINEER` | Returns engineer profile, service cities, and available cities list |
| `PUT /api/account/engineer/profile` | `ENGINEER` | Updates headline, bio, years experience, specialties, primary city, and service cities |
| `GET /api/account/engineer/verification` | `ENGINEER` | Returns current license status & uploaded license documents metadata |
| `POST /api/account/engineer/verification` | `ENGINEER` + Verified Email | Multipart license document upload (PDF/JPG/PNG) + license metadata -> sets status `PENDING` |
| `GET /api/account/engineer/projects` | `ENGINEER` | Lists engineer's built structures & residential sample plans |
| `POST /api/account/engineer/projects` | `ENGINEER` + Verified Email | Creates project + processes multi-photo uploads with Sharp + computes 64-bit `dHash` duplicate warning flags |
| `PUT /api/account/engineer/projects/:id` | `ENGINEER` | Edits existing project & appends/reorders photos; recalculates publishing/score |
| `DELETE /api/account/engineer/projects/:id` | `ENGINEER` | Soft-deletes project; recalculates publishing/score |

### Hire Requests, Messaging & Reviews (`src/routes/requests.ts` mounted at `/api/requests`)
| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `POST /api/requests` | `CLIENT` + Verified Email | Creates hire request (validates non-self, published engineer, future date, 14-day expiry) |
| `GET /api/requests` | `CLIENT` or `ENGINEER` | Lists user's sent or received hire requests newest-first |
| `GET /api/requests/:id` | Participant only | Returns request detail, thread messages, review, and reveals contact info only once `ACCEPTED` / `IN_PROGRESS` / `COMPLETED` |
| `POST /api/requests/:id/action` | Participant only | Executes state machine transition (`ACCEPT`, `DECLINE`, `WITHDRAW`, `START`, `CONFIRM_COMPLETE`, `CANCEL`); dual confirmation transitions to `COMPLETED` and recalculates rankings |
| `POST /api/requests/:id/messages` | Participant only | Appends message to hire request thread |
| `POST /api/requests/:id/review` | `CLIENT` | Submits review on completed hire request |
| `POST /api/requests/reviews/:reviewId/reply` | `ENGINEER` | Engineer posts public reply to a review |
| `POST /api/requests/reviews/:reviewId/report` | Required | Flags review for admin moderation |

### Admin Console Routes (`src/routes/admin.ts` mounted at `/api/admin` — `ADMIN` role enforced)
| Method & Path | Description |
| :--- | :--- |
| `GET /api/admin/verifications` | Returns pending verification queue and all engineer profiles |
| `GET /api/admin/verifications/:engineerId` | Returns engineer profile + private license documents |
| `GET /api/admin/licenses/:documentId/file` | Streams private license PDF/image inline (`Content-Disposition: inline`) |
| `POST /api/admin/verifications/:engineerId/approve` | Marks engineer `VERIFIED`, recalculates `isPublished` & global rankings, logs audit entry |
| `POST /api/admin/verifications/:engineerId/reject` | Marks `REJECTED` with required reason, unpublishes profile, logs audit |
| `POST /api/admin/verifications/:engineerId/suspend` | Suspends user + engineer profile with reason |
| `POST /api/admin/verifications/:engineerId/unsuspend` | Restores user account and recalculates publishing eligibility |
| `GET /api/admin/moderation` | Lists pending projects (with duplicate `dHash` flags) + open review reports |
| `POST /api/admin/projects/:projectId/approve` | Approves project, updates `isPublished`, score, and rankings |
| `POST /api/admin/projects/:projectId/reject` | Rejects project with reason, recalculates score/rankings |
| `POST /api/admin/reviews/:reviewId/moderate` | Hides or restores flagged review + marks reports `ACTIONED`/`DISMISSED` |
| `GET /api/admin/audit` | Returns paginated/filtered admin audit log |
| `POST /api/admin/import-csv` | Bulk-imports validated engineer records (CSV/JSON) into Postgres with auto-generated profiles & projects |

### Gemini AI Studio & Chatbot Routes (`src/routes/ai.ts` mounted at `/api/ai`)
| Method & Path | Description |
| :--- | :--- |
| `POST /api/ai/chat` | Standard synchronous multi-turn Gemini chat supporting attachments (`image/png`, `image/jpeg`, `image/webp`, `application/pdf`, `text/plain`, `text/csv`, `text/markdown`, `application/json`), directory context items, language instruction, personas (`advisor`, `codes`, `site`), Search/Maps grounding, and automatic resilient fallback on `429`/`503` between `gemini-4-hydrogen` and `gemini-3.1-flash-lite` |
| `POST /api/ai/chat/stream` | Server-Sent Events (`text/event-stream`) streaming chat emitting `delta`, `fallback`, `done` (with grounding `sources` & active `model`), and `error` events |
| `POST /api/ai/search-grounding` | Standalone grounded query using `{ googleSearch: {} }` |
| `POST /api/ai/maps-grounding` | Standalone location-aware query using `{ googleMaps: {} }` + optional `userLocation` `latLng` retrievalConfig |
| `POST /api/ai/image` | Architectural & structural concept image generator / editor using `gemini-nano-banana-2.1` (`1:1`, `3:4`, `4:3`, `16:9`, `9:16` at `1K`/`2K`, with optional `sourceImageBase64` editing) |

---

## 7. Frontend Pages & Interactive Modules (`src/pages/*` & `src/components/*`)

### Route Map (`src/App.tsx`)
| Path | Component | Access | Key Functionality |
| :--- | :--- | :--- | :--- |
| `/` | `HomePage` | Public | Editorial hero, animated stats (`AnimatedCounter`), 3D viaduct showcase card, cascading Country/Region/City search, 3 tool cards, country filter pills with `layoutId`, featured grid, Top 5 table |
| `/browse` (`/browse/:country/:region/:city`) | `BrowsePage` | Public | Instant client-side search + quick filter chips (`Verified only`, `Top ranked`, `With 3D model`), specialty filter, sort selector, `DirectoryGridSkeleton`, animated card grid |
| `/map` | `MapPage` | Public | Interactive Google Map of all matching practitioners + clickable pins + side/bottom inspection card |
| `/rankings` | `RankingsPage` | Public | Scope switcher (`City`, `Region`, `Country`, `World` with `layoutId`), rank delta badges vs yesterday, responsive leaderboard table |
| `/studio` | `Studio3DPage` | Public | Interactive WebGL 3D lab with 4 category tabs + 18 assemblies, camera presets (`isometric`, `elevation`, `plan`, `detail`), exploded view slider, material finish picker, layer visibility toggles, live structural load calculator (`spanMeters`, `maxLoadKn`, `safetyFactor`), and linkable practitioner matching |
| `/assistant` | `AssistantPage` | Public | Dedicated **Engineering AI & Concept Studio**: 3 engineering personas, model selector (`gemini-4-hydrogen`, `gemini-3.1-flash-lite`, `gemini-4-neon`, `gemini-4-carbon`), grounding modes, multimodal chat panel, and architectural concept image studio |
| `/engineers/:slug` | `EngineerProfilePage` | Public | Profile header, verification badge, sliding `Portfolio / Reviews / About & Location` tabs, **Selectable Project Reference bar** (links to Hire, targeted Review, or 3D Studio), inline 3D model viewers, per-project mini-maps, verified review module |
| `/engineers/:slug/projects/:projectId` | `ProjectDetailPage` | Public | Full project detail with breadcrumbs, 3D viewer, high-res photo gallery, and site map |
| `/hire/:slug` | `HireEngineerPage` | `CLIENT` | Multi-field hire request form supporting `?project=...` pre-fill |
| `/requests` & `/requests/:id` | `RequestsListPage`, `RequestDetailPage` | `CLIENT`/`ENGINEER` | Hire inbox + full request workspace with state actions, contact reveal after acceptance, real-time thread polling/updates, and completion review workflow |
| `/account`, `/account/engineer/*` | `ClientAccountPage`, `Engineer*Pages` | Role-gated | Profile management, avatar upload, license submission, project + photo creation/editing |
| `/admin/*` | `Admin*Pages` | `ADMIN` | License verification queue + inline file viewer, duplicate-flag project moderation, review report moderation, audit log viewer, bulk CSV/JSON importer |
| `/login`, `/signup`, `/verify-email`, `/reset-password`, `/admin/setup`, `/terms`, `/privacy` | `AuthPages` | Public | Full auth suite + one-click demo logins + legal pages |

### 18 Procedural 3D Civil Engineering Structures (`src/lib/studio3d.ts` + `src/three/models.ts`)
1. **Bridges & Transit (`bridges`):** `cable_bridge` (Cable-Stayed River Span), `metro_viaduct` (Elevated Metro Rail Viaduct), `flyover_interchange` (Multi-Level Highway Flyover), `steel_truss` (Long-Span Steel Warren Truss)
2. **Towers & Frames (`buildings`):** `diagrid_tower` (Diagrid Steel Commercial Frame), `moment_frame` (Seismic Moment-Frame Mid-Rise), `mass_timber` (Cross-Laminated Mass-Timber Portal)
3. **Geotech & Water (`geotech`):** `deep_piles` (Cast-in-Place Deep Pile Group), `retention_wall` (Anchored Secant-Pile Retention Wall), `tunnel_bore` (Precast Segmental TBM Tunnel Ring), `slope_stabilization` (Soil-Nailed Slope Stabilization Wall), `marine_berth` (Marine Container Terminal Berth), `water_clarifier` (Radial Water Treatment Clarifier), `reservoir_dam` (Concrete Gravity Dam & Spillway)
4. **Residential Plans (`residential`):** `foundation_cutaway` (Post-Tensioned Slab & Courtyard Cutaway), `home_cantilever` (Hillside Cantilevered Steel Residence), `home_coastal` (Elevated Coastal Concrete Pier Home), `home_duplex` (Two-Story Urban Concrete & Brick Duplex)

### Seeded Global Registry (`src/lib/seed.ts`)
Automatically populates on first API call if fewer than 10 engineer profiles exist:
- **7 Countries:** India, United States, United Kingdom, Canada, Germany, Japan, United Arab Emirates (covering major cities such as Bengaluru, Mumbai, New Delhi, Hyderabad, Chennai, Pune, Kochi, Ahmedabad, Kalaburagi, Mysuru, San Francisco, Seattle, Austin, London, Toronto, Berlin, Tokyo, Dubai).
- **20 Published Engineers:** Mix of experienced built-infrastructure engineers (e.g., David Chen `GL-102`, Elena Rodriguez `GL-101`, Priya Kulkarni `IN-106`, Arjun Nair `IN-103`, Marcus Vance `GL-104`, plus Indian CE-101..CE-110 practitioners) and new licensed engineers showcasing the 5 architectural home design plans (`FIVE_HOME_DESIGNS`), complete with seeded reviews, replies, and hire requests.

---

## 8. Core Domain Rules & Algorithms (`src/lib/domain.ts`)

1. **Publishing Gate (`computeIsPublished`)**
   ```ts
   verificationStatus === 'VERIFIED' &&
   !userSuspended &&
   (approvedBuiltCount >= 1 || approvedSamplePlanCount >= 5)
   ```
2. **Composite Score (`calculateEngineerScore`)**
   - Verified status: `+20` pts
   - Approved built structures: `min(count, 12) * 3.5` (up to `42` pts)
   - Approved sample plans: `min(count, 5) * 1.2` (up to `6` pts)
   - Completed hires: `min(count, 20) * 1.5` (up to `30` pts)
   - Experience: `min(max(years, 0), 40) * 0.25` (up to `10` pts)
   - Bayesian Review Score (prior `3.5`, weight `2`): `bayesianAvg * 3.0 + min(reviewCount, 10) * 0.4`
   - Rounded to 1 decimal place.
3. **Dense Multi-Scope Ranking (`computeRankings`)**
   - Sorts all published engineers by `score DESC, id ASC` and assigns sequential dense ranks (`1, 2, 3...`) independently per `cityId`, `regionId`, `countryId`, and globally (`rankWorld`).
4. **Hire Request Lifecycle (`canTransitionHireRequest`)**
   - `PENDING` -> `ACCEPT` (Engineer) | `DECLINE` (Engineer) | `WITHDRAW` (Client)
   - `ACCEPTED` -> `START` (Engineer) | `CONFIRM_COMPLETE` | `CANCEL`
   - `IN_PROGRESS` -> `CONFIRM_COMPLETE` | `CANCEL`
   - Contact email/phone & property address remain hidden until status reaches `ACCEPTED`, `IN_PROGRESS`, or `COMPLETED`.
5. **Perceptual Duplicate Detection (`isDuplicatePhotoHash`)**
   - Computes 64-bit difference hash (`dHash`) during `sharp` upload processing and flags images with Hamming distance `<= 6` for admin moderation review.

---

## 9. How to Run, Test & Deploy

### Local Development
1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure `.env` from `.env.example` (PostgreSQL `SQL_*` vars + `GEMINI_API_KEY` + optional `VITE_GOOGLE_MAPS_API_KEY`).
3. Push Drizzle schema to PostgreSQL:
   ```bash
   npx drizzle-kit push
   ```
4. Optionally seed manually (auto-seeds on first API request too):
   ```bash
   npm run seed
   ```
5. Start the combined Express + Vite server on port `3000`:
   ```bash
   npm run dev
   ```

### Verification Commands
- **TypeScript Lint:** `npm run lint` (`tsc --noEmit`)
- **All 35 Unit Tests:** `npx tsx --test src/lib/*.test.ts`
  - `chat-attachments.test.ts` (5 tests)
  - `csvDirectory.test.ts` (5 tests)
  - `domain.test.ts` (7 tests)
  - `engineerSearch.test.ts` (10 tests)
  - `projectMap.test.ts` (4 tests)
  - `reviews.test.ts` (2 tests)
  - `studio3d.test.ts` (2 tests)
- **Production Build & Start:**
  ```bash
  npm run build
  npm run start
  ```

---

## 10. Master Replication Prompt (Paste Into Any Other AI Model)

Use the prompt block below if you want another AI coding model to build this exact same application from scratch with all features, architecture, and design polish intact:

```markdown
Build a production-grade full-stack web application called **Civil Engineer Directory** using TypeScript, React 19, Vite, Tailwind CSS v4, Motion (`motion/react`), Three.js (`three`), Express (`server.ts`), PostgreSQL with Drizzle ORM, Firebase Authentication, `@vis.gl/react-google-maps`, and the official `@google/genai` SDK.

### 1. Visual Design System & Motion
- Palette: Warm parchment background `#FAF9F6`, crisp white cards `#FFFFFF`, slate ink `#0F172A` & `#475569`, hairline borders `#E2E0D8`, terracotta accent `#B83B0A` (`#922D06` hover, `#FDF4EE` tint).
- Typography: `Fraunces` display serif, `Plus Jakarta Sans` UI body, `JetBrains Mono` (`tabular-nums`) for codes, scores, ranks, and dates.
- Motion choreography (`<MotionConfig reducedMotion="user">`):
  - Sticky header scroll progress hairline (`useScroll` + `useSpring`).
  - Shared `layoutId` sliding terracotta indicators on desktop nav links, Home country filter tabs, Rankings scope tabs, and Profile tabs.
  - Eased `AnimatedCounter` (clamped `[0, 1]` progress), warm shimmer `DirectoryGridSkeleton`, hover card elevation (`-2px`), image zoom, and `prefers-reduced-motion` support.

### 2. PostgreSQL + Drizzle Database (`src/db/schema.ts`)
Implement normalized tables and enums for:
- `users`, `email_tokens`
- Location hierarchy: `countries`, `regions`, `cities`, `geocode_cache`
- `engineer_profiles` (with `verificationStatus`, `isPublished`, `score`, `scoreYesterday`, `rankCity/Region/Country/World`), `engineer_service_cities`, `license_documents`
- `projects` (`BUILT` | `SAMPLE_PLAN`, `model3dType`, `approvalStatus`, duplicate `flags`), `project_photos` (with 64-bit `dHash`)
- `hire_requests`, `messages`
- `reviews`, `review_replies`, `review_reports`, `audit_logs`

### 3. Core Business Rules (`src/lib/domain.ts`)
- Publishing gate: Engineer is published iff `VERIFIED`, not suspended, and has `>= 1` approved `BUILT` project OR `>= 5` approved `SAMPLE_PLAN` projects.
- Scoring: Verified (`+20`) + built (`min(n,12)*3.5`) + sample (`min(n,5)*1.2`) + completed hires (`min(n,20)*1.5`) + experience (`min(years,40)*0.25`) + Bayesian-weighted client review rating.
- Dense rankings per City, Region, Country, and World.
- Hire lifecycle state machine (`PENDING`, `ACCEPTED`, `DECLINED`, `WITHDRAWN`, `EXPIRED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`) hiding client/engineer contact details until accepted.
- Perceptual 64-bit `dHash` duplicate image flagging via `sharp` on upload.

### 4. Key Features & Pages
1. **Home (`/`)**: Hero monograph, animated registry counters, clickable 3D viaduct showcase, Country/Region/City cascading filter bar, 3 tool cards (Global Map, 3D Studio, AI Studio), country filter pills, featured grid, Top 5 preview.
2. **Browse Directory (`/browse`)**: Multi-field instant search (`name`, `CE/GL` ID, city, specialty, notable work), quick filter chips (`Verified only`, `Top ranked`, `With 3D model`), specialty dropdown, sort options, and shimmer skeleton loading.
3. **Global Map (`/map`)**: Interactive Google Map with custom markers, InfoWindows, bounds fitting, and live filters.
4. **Scope Rankings (`/rankings`)**: `City / Region / Country / World` leaderboard with rank movement deltas and location filters.
5. **Interactive 3D Structural Studio (`/studio`)**: Three.js WebGL viewport with 18 procedural structural assemblies across 4 categories (Bridges & Transit, Towers & Frames, Geotech & Water, Residential Plans), orbit controls, explode-layers slider, layer visibility toggles, camera presets (`isometric`, `elevation`, `plan`, `detail`), material finishes, and live structural load calculations.
6. **Engineer Profile & Selectable Project Workflow (`/engineers/:slug`)**:
   - Sliding `Portfolio / Reviews / About & Location` tabs.
   - Selectable project button on every portfolio card opening a sticky `Selected Project Reference` bar linking to `/hire/:slug?project=...`, targeted reviews (`?tab=reviews&project=...`), or `/studio?project=...`.
   - Inline expandable 3D models and per-project mini-maps, plus verified client review module.
7. **Engineering AI & Concept Studio (`/assistant`) + Persistent Floating Chatbot**:
   - Powered server-side by `@google/genai` (`POST /api/ai/chat` and SSE `POST /api/ai/chat/stream`) with resilient fallback across `gemini-4-hydrogen` and `gemini-3.1-flash-lite` (plus `gemini-4-neon` / `gemini-4-carbon`).
   - Supports file attachments up to 5MB (PNG/JPG/WEBP/PDF/TXT/CSV/MD/JSON), attaching live directory engineers or 3D assemblies as structured context, 3 engineering personas, Google Search & Google Maps grounding with clickable citations, 9 response languages, Web Speech voice input/TTS, Markdown rendering + `.md` transcript export, and architectural image generation/editing via `gemini-nano-banana-2.1` (`POST /api/ai/image`).
8. **Auth, Dashboards & Admin Console**:
   - Argon2id local auth + Firebase Auth + persisted Bearer session (`localStorage`), email verification, password reset, client/engineer dashboards, hire workspace with messaging, and Admin Console (private license document viewer, project/review moderation, audit log, CSV/JSON bulk importer).

Include comprehensive unit tests (`node:test` via `tsx --test`) covering domain rules, search chips, CSV/JSON parsing, 3D assemblies, chat attachments, project maps, and review validation, plus automatic seeding for 7 countries and 20 practitioners on first startup.
```
