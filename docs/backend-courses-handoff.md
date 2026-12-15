# Backend handoff: Catalog, Enrollment and the session token

Status: agreed 2026-10-12. **Updated 2026-12-02:** the LiveKit token endpoint described in §5.6 is replaced by
`POST /api/v1/sessions` (opening a Session: no room, no agent; the new system's
[backend hand-off](https://github.com/Becan-Learning/becan-workspace/blob/dev/docs/specs/backend-hand-off.md) §1). The rest of this page (Catalog, Enrollment) is current. Target repo: `Becan-Learning/bcn-backend-main@dev`.
Builds on the Account work ([backend-auth-handoff.md](backend-auth-handoff.md), merged in web
PR #21). Terms: **Catalog, Course, Chapter, Lesson, Enrollment** in [GLOSSARY.md](../GLOSSARY.md).
The web side of the same feature: [specs/courses-enrollment.md](specs/courses-enrollment.md).

Out of scope here: subscriptions, payment, quota and progress. Each one gets a hook below (§7) so
it can be added later without reshaping these tables.

## 1. What changes, in one paragraph

The Catalog moves from a hard-coded file in the web (`src/lib/data/catalog.ts`) into Postgres,
filled by an idempotent seed exactly like Institutions and Majors. Students enroll in Courses and
un-enroll from them. Un-enrolling **ends** an Enrollment and never deletes it. The backend, not the
web, opens the Session (originally issuing the LiveKit token, now `POST /sessions`), and it does so only for a published Chapter of a Course the student
is actively enrolled in. The web keeps no catalog data and no LiveKit secret.

## 2. Topology

- The browser talks to the web origin only. Today the web rewrites `/api/auth/*` to the
  backend. It now **also rewrites `/api/v1/*`** to `${BACKEND_URL}/api/v1/*`, so the browser
  calls enroll, un-enroll and the session endpoint same-origin, with the first-party session cookie.
- The web's server code also calls `/api/v1/*` directly (server-to-server) to render pages. For
  per-student calls it forwards the student's `cookie` **and `x-forwarded-for`**, so rate limits
  and logs see the student's IP and not the web server's.
- No CORS change: `CORS_ORIGIN` remains the single web origin.

## 3. Schema

New file `src/db/schema/catalog-schema.ts`, exported from the `src/db/schema/index.ts` barrel,
with its relations added to `db` in `src/db/index.ts`. Follow the existing conventions:
snake_case columns, `timestamp(...)` the same way the current tables use it, and explicit
`onDelete` on every FK.

### 3.1 `course`

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | Stable slug, `^[a-z0-9][a-z0-9_-]{0,79}$`. **One id everywhere:** the URL segment (`/c/acct-101`), the Bunny folder (`courses/{id}/…`) and the agent's `course_id`. Never renamed; add a new row instead. |
| `code` | text, not null | The university's code in Latin script, e.g. `ACCT 101`. |
| `name_ar`, `name_en` | text, not null | |
| `institution_id` | text, not null, FK → `institution.id` **restrict** | A Course belongs to exactly one Institution. |
| `icon` | text, not null | One of `coins bars blocks torus flask atom donut cube bolt` (the web's `IconKey`). Check constraint or a pg enum. |
| `tone` | text, not null | One of `lilac base deep amber walnut olive oliveDark` (the web's `Tone`). Check constraint or a pg enum. |
| `sort_order` | integer, not null, default 0 | |
| `created_at` | timestamp, default now | |

Index: `course_institution_id_sort_idx` on `(institution_id, sort_order)`.

### 3.2 `chapter`

| Column | Type | Notes |
|---|---|---|
| `course_id` | text, not null, FK → `course.id` **cascade** | |
| `number` | integer, not null, check `>= 1` | 1-based. The Bunny folder is `ch_{number}` by convention, so there is no content column. |
| `title_ar`, `title_en` | text, not null | |
| `minutes` | integer, not null, check `> 0` | Expected length shown on the chapter card. |
| `lesson_count` | integer, not null, check `>= 0` | Number of Lessons. Must match `number_of_lessons` in the Chapter's `lessons_list.json` once published. |
| `published` | boolean, not null, default `false` | `false` means "coming soon": listed, but no session can open. |
| `created_at` | timestamp, default now | |

Primary key: `(course_id, number)`.

The Chapter has no other content columns. Lesson names and plans stay in Bunny, and the session
page and the agent read them there.

### 3.3 `enrollment`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid PK, `defaultRandom()` | |
| `user_id` | text, not null, FK → `user.id` **cascade** | Deleting an Account erases its Enrollments. Un-enrolling does not (see `ended_at`). |
| `course_id` | text, not null, FK → `course.id` **restrict** | |
| `enrolled_at` | timestamp, not null, default now | |
| `ended_at` | timestamp, null | `null` means active. |
| `end_reason` | pg enum `enrollment_end_reason`, null | Values today: `unenrolled`. Later: `expired`, `plan_changed`, … |

Constraints and indexes:

- Check: `(ended_at IS NULL) = (end_reason IS NULL)`.
- **Partial unique index** `enrollment_active_user_course_uidx` on `(user_id, course_id) WHERE
  ended_at IS NULL`. The database guarantees one active Enrollment per Course per student, and
  the same index serves every "my active Enrollments" lookup (its leading column is `user_id`),
  so no second index is needed.

Rules:

- Enrolling always **inserts a new row**. Ending one sets `ended_at = now()` and `end_reason`.
  An ended row is never reactivated or deleted: every row is one window of time, and the later
  limit on active Enrollments and the expiry work will count these windows.
- A student may enroll in a Course of any Institution, not only their own.
- A Course with no published Chapters can still be enrolled in.

### 3.4 Migration

`pnpm db:generate` → review the SQL (check that the partial index has its `WHERE` and that the
check constraints are present) → `pnpm db:migrate`.

## 4. Seed

New `src/db/seed-data/catalog.ts` and a `seedCatalog()` in `src/db/seed.ts`, run after
`seedInstitutions()` in the same `pnpm db:seed` (and therefore in the Vitest global setup). It
upserts Courses by `id` and Chapters by `(course_id, number)`, and **never deletes** rows, because
Enrollments reference Courses. `sort_order` is the index in the file × 10, the same as Institutions.

Contents:

1. **`becan-test`**, the only Course whose content actually exists in Bunny today
   (`courses/becan-test/ch_1/` has `lessons_list.json`, `slides.pdf` and the lesson plans). It is a
   test course, Institution `ksu`, code `TEST 101`,
   name `{ ar: "مقرر تجريبي — فيزياء عامة", en: "Test Course — General Physics" }`, icon `atom`,
   tone `deep`. It has one Chapter: number 1,
   `{ ar: "الوحدات والأبعاد", en: "Units and Dimensions" }`, 20 minutes, `lesson_count` 2,
   **published**.
2. **The nine display Courses** currently in the web's `src/lib/data/catalog.ts` (`ACCT 101`, `ECON
   101`, `MGT 101`, `MATH 101`, `CHEM 101`, `PHYS 101`, `STAT 101`, `CS 101`, `EE 201`). Copy their
   names, icon, tone and chapter titles/minutes as they are. Use the id `code.toLowerCase()` with
   the space replaced by `-` (`acct-101`). The Institution comes from the web's `university` field
   (`ksu` or `kau`). Use the old per-chapter `topics` number as `lesson_count`. **Every one of their
   Chapters is unpublished**, because none of them has content in Bunny. The web's `college`
   field is dropped.

The seed is a stand-in for the real Catalog. When real content is uploaded, its Course gets a row
here named after its Bunny folder, and each Chapter is flipped to `published` as its folder
lands.

## 5. Endpoints

All of them live under `/api/v1` and use the existing error envelope `{ error: { message, code? } }`
through `AppError` and Zod, which `errorHandler` maps to 400. Names are returned as
`Localized = { ar, en }`, the same as Institutions, so the web renders them without mapping.
Layering is the usual `routes/` → `controllers/` → `services/` → `repositories/`.

Shared shapes:

```ts
type CourseSummary = {
  id: string;
  code: string;
  name: Localized;
  institution: { id: string; name: Localized };
  icon: IconKey;
  tone: Tone;
  chapterCount: number;           // all Chapters
  publishedChapterCount: number;  // what the student can open today
};

type ChapterDto = {
  number: number;
  title: Localized;
  minutes: number;
  lessonCount: number;
  published: boolean;
  /** ADR 0019 (workspace): the Versions students can play, by Explanation language; each value that language's Paces
      in the order detailed, standard, revision. A language that is not available has no key; nothing available is `{}`. */
  availability: { Arabic?: Pace[]; English?: Pace[] };
};

type EnrollmentDto = {
  enrolledAt: string;   // ISO 8601
  course: CourseSummary;
};
```

### 5.1 `GET /courses?institution=<id>` (public)

- Lists Courses as `CourseSummary[]`. `institution` is optional: without it every Course is
  returned, and with an unknown id the result is `[]`, not 404.
- Order: Institution `sort_order`, then Course `sort_order`, then `code`.
- One query: join `institution` and aggregate the chapter counts with
  `count(*) / count(*) FILTER (WHERE published)` grouped by course. No N+1.
- Headers: `Cache-Control: public, max-age=60, s-maxage=300`.
- 400 if `institution` doesn't match the slug pattern.

### 5.2 `GET /courses/:courseId` (public)

- Returns `CourseSummary & { chapters: ChapterDto[] }`, with chapters ordered by `number`.
- 404 `COURSE_NOT_FOUND`.
- Headers: the same cacheable `Cache-Control` as 5.1.

### 5.3 `GET /me/enrollments` (`requireSession`)

- Returns the signed-in student's **active** Enrollments as `EnrollmentDto[]`, newest
  `enrolled_at` first.
- One query, served by the partial unique index.
- Headers: `Cache-Control: private, no-store`.
- The web uses this one call for the dashboard and to answer "am I enrolled?" on the course page
  and the session page.

### 5.4 `PUT /me/enrollments/:courseId` (`requireSession`)

- Enrolls the student. It's **idempotent**: 201 with the `EnrollmentDto` when it creates a row,
  and 200 with the existing active one when there already is one.
- 404 `COURSE_NOT_FOUND`.
- Insert with `ON CONFLICT (user_id, course_id) WHERE ended_at IS NULL DO NOTHING`, then read the
  active row back. Run it in a transaction, because the later limit on active Enrollments is a
  count inside this same transaction (§7).
- Headers: `Cache-Control: no-store`.

### 5.5 `DELETE /me/enrollments/:courseId` (`requireSession`)

- Ends the active Enrollment:
  `UPDATE … SET ended_at = now(), end_reason = 'unenrolled' WHERE user_id = $1 AND course_id = $2
  AND ended_at IS NULL`.
- It's **idempotent**: 204 whether or not a row was active, including for an unknown course id.

### 5.6 `POST /sessions` (`requireSession`), replacing `POST /livekit/token`

**Replaced 2026-12-02.** The token endpoint, its `experience` field, the participant attributes (`course_id`, `chapter_id`, `language`, `experience`, `user_id`, `user_name`) and the
per-user token rate limit are gone from the web's point of view: the web no longer joins a room to open a Chapter.

Body (Zod): `{ courseId: string, chapterNumber: number, language: "Arabic" | "English" }` (the Explanation language).

Checks, in this order, as before: the Chapter exists (404 `CHAPTER_NOT_FOUND`), the student has an active Enrollment (403 `NOT_ENROLLED`), the Chapter is published
(`CHAPTER_NOT_PUBLISHED`), then the Allowance (403 `SESSIONS_USED_UP` or `MINUTES_USED_UP`). A missing or expired sign-in is 401; the web sends the student to sign-in.

Refused too (ADR 0019, 2026-12-09): 409 `LANGUAGE_NOT_AVAILABLE` when the Chapter does not offer `language`. The page read the Chapter's `availability` and offers only its languages, so this means the page was stale: the web shows its failure state and the next press reloads the page.

Response: 200 `{ sessionId, grantedSeconds, secondsLeft, sessionLimit, liveAnswers: { cap, used }, resume: { lesson, topic, finished } | null, pace, paces }`, `Cache-Control: no-store`. `paces` is the Session's Paces (the Chapter's in `language`, in the order detailed, standard, revision) and `pace` is one of them; the web passes both to the player and offers only `paces`.
The web plays the Chapter on the device from the Greeting and writes the Resume point (`PUT /me/progress/:courseId/:chapterNumber`) and the Pace (`PUT /me/pace`).
Calling the tutor (a room, a dispatched agent) is a separate endpoint, `POST /sessions/:id/tutor`, used from W4. It takes **no body**: the backend stored the Session's language and Paces when it opened.

### 5.7 `GET /plans` (public)

Added 2026-10-26 for the pricing pages and the mock checkout (web PR "mock checkout"). The web
reads it server-side in `src/lib/plans/` and caches it for 5 minutes, like the Catalog.

- Returns the **Listed** Plans in display order. Headers: `Cache-Control: public, max-age=300`.
- `priceHalalas` is what one Period costs, **VAT (15%) included**, in halalas; Free is `0`. A
  Period is 30 days. The web shows `priceHalalas / 100` riyals, minutes as `seconds / 60`, and
  derives the net and VAT from the gross price.
- Every `limits` value may be `null`, meaning **unlimited**. The web never shows "null".
- `badge` is `null` when the Plan has none. `featured` marks the one Plan drawn as the main card.
- The web validates the response with Zod. An empty list, a missing field or a wrong type counts
  as a failed read: the landing hides its Pricing section, and `/plans` and `/checkout` show an
  error with a retry.
- No payment is taken yet. The web checkout is a mock and sends nothing to the backend, so no
  student's Plan changes (see [STATE.md](STATE.md), section 1).

```json
{
  "plans": [
    {
      "id": "lite",
      "name": { "ar": "باقة لايت", "en": "Lite plan" },
      "priceHalalas": 9000,
      "featured": true,
      "badge": { "ar": "الأنسب للبداية", "en": "Best for getting started" },
      "limits": { "sessions": 25, "seconds": 15000, "enrollments": null, "sessionSeconds": 1800, "minStartSeconds": 180 }
    }
  ]
}
```

Seed values: `free` (0, 6 sessions, 3600 s, 1 Course), `lite` (9000, 25 sessions, 15000 s,
unlimited Courses, featured), `pro` (14900, 50 sessions, 30000 s, unlimited Courses, badge
"الأنسب قبل الاختبارات" / "Best before exams"). The Plan `id` is the same one `GET /me/allowance`
returns in `plan.id`, which is how the web marks a student's current Plan and looks up its price.

## 6. Rate limits and scale

- The global `apiRateLimiter` is 100 requests per 15 minutes **per IP**. At that level, a
  university network where many students share one NAT'd IP is blocked within minutes. Raise it to
  **1000 per 15 minutes per IP**. It stays the coarse abuse guard, and the per-account limits
  below do the real throttling.
- Enroll and un-enroll (`PUT`/`DELETE /me/enrollments/:courseId`) get a per-account limiter of 30
  per minute.
- Catalog reads are public and the same for every student. They carry `public` cache headers,
  and the web caches them server-side for 5 minutes, so as students grow the backend still sees
  roughly one catalog read per page type per 5 minutes per web instance.
- Per-student reads are one indexed query each. Nothing per-student is ever stored in a shared
  cache.

## 7. Hooks for later (not built now)

- **Limit on active Enrollments per subscription tier:** inside the enroll transaction (§5.4),
  `SELECT count(*) … WHERE user_id = $1 AND ended_at IS NULL FOR UPDATE` (or an advisory lock
  on the user id), then reject with 409 `ENROLLMENT_LIMIT`.
- **Time-bounded Enrollments:** add `expires_at`. Either a job ends expired rows
  (`end_reason = 'expired'`), or "active" becomes `ended_at IS NULL AND (expires_at IS NULL OR
  expires_at > now())`. The partial unique index stays on `ended_at` alone.
- **Abuse by enrolling and un-enrolling in turn:** the kept rows let a rule count Enrollments
  *started* per period.
- **Quota (minutes):** the token endpoint is the single choke point. It will need a `session`
  record (room, user, course, chapter, started/ended), filled from LiveKit room webhooks or an
  agent report. Name it something like `tutoring_session` so it isn't confused with Better Auth's
  `session` (the backend glossary's **Device session**).
- **Progress:** see [progress-feature.md](progress-feature.md).
- **Admin Catalog management:** these tables are already the source of truth, so admin CRUD is
  just new endpoints.

## 8. Tests (Supertest + the `_test` database)

- **Catalog:**
  - The list with and without `institution`, its order, and its counts (`becan-test` has 1/1,
    `acct-101` has 10/0).
  - Unknown institution returns `[]`.
  - A bad slug returns 400.
  - The detail endpoint returns chapters in order, and an unknown course returns 404.
  - Both return the cache header.
- **Enrollment:**
  - Every endpoint returns 401 without a session.
  - Enrolling returns 201, and enrolling again returns 200 with the same `enrolledAt`.
  - The list shows the Enrollment.
  - Un-enrolling returns 204, the list is empty, and the row still exists with
    `end_reason = 'unenrolled'`.
  - Re-enrolling returns 201 and creates a second row.
  - Un-enrolling when not enrolled returns 204.
  - Enrolling in an unknown course returns 404.
  - Two concurrent `PUT`s leave exactly one active row.
- **Token:**
  - Returns 401 without a session and 400 for a bad body.
  - An unknown chapter returns 404, not being enrolled returns 403, and an unpublished chapter
    returns 409.
  - For an enrolled student on `becan-test` chapter 1 it returns 200. Decode the JWT and assert
    the attributes table above, `identity`, and that the room has the `ss_` prefix.
- The truncation in tests must also clear `enrollment`. Catalog rows stay seeded.

## 9. Docs to update in the backend repo

- `GLOSSARY.md`: add **Catalog, Course, Chapter, Lesson, Enrollment** (the definitions are in the
  web glossary), and record that un-enrolling *ends* an Enrollment.
- `AGENTS.md`: catalog seed notes, the LiveKit env vars, and the per-account limiters.
