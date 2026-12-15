# State of the project

What exists today, what a reviewer must not "fix", the pitfalls that still apply, and the decisions still open.
Checked against the code on 2026-12-15 (after Next 16.5.1 and zod 4, the single backend client, the split files, the late-load failures and bcn-stage 0.12.0).

- Read it with `CLAUDE.md` (identity, direction, project map) and `AGENTS.md` (Next.js 16 docs).
- This is the current state, not a change log: edit a section in place when behaviour changes. The dated notes up to 2026-12-09 are in
  [`archive/STATE-until-2026-12-09.md`](archive/STATE-until-2026-12-09.md) (Arabic, as written); [`archive/README.md`](archive/README.md) maps each old section to its new place.
- The code is the reference for the session screen; [`design-brief-session.md`](design-brief-session.md) describes its states.

## 1. What exists

**Pages** (`src/app/[locale]/`; Arabic has no prefix, English is under `/en`):

| Area | Routes |
|---|---|
| Marketing | `/` (`_home/`) · `/plans` · `/faq` · `/contact` · `/request` · `/request/sent` · `/status` · `/maintenance` · `/terms` · `/privacy` · `/cookies` |
| Catalog | `/courses` · `/c/[code]` (chapters: free, open or locked by the Plan) |
| Account | `/sign-in` · `/join` · `/forgot-password` · `/reset-password` · `/verify-email` · `/two-factor` (the admin's second step) |
| Student | `/home` · `/session/[code]/[n]` · `/settings` (`account`, `subscription`, `data`, `delete`) |
| Payment | `/checkout` (the bank-transfer payment page) |
| Other | `/api/forms/contact` · `/api/forms/request` · `robots.ts` · `sitemap.ts` · `not-found` · `global-error` |

- **Data.** The account, catalog, enrollments, allowance, plans and sessions come from the backend through `src/lib/backend/` (ADR 0004: no database and no secrets here; `next.config.ts` rewrites `/api/auth/*` and `/api/v1/*`).
  Catalog and plan reads are cached for five minutes; the allowance and enrollments are not. Base content comes from `CONTENT_CDN_URL`; its JSON goes through the `/cdn/courses/*` rewrite (the zone sends no CORS headers for it).
- **A Chapter's availability is the backend's alone** (ADR 0019): `chapterSchema.availability` maps an Explanation language to its Paces. `availableLanguages` (`lib/session/explanation-language.ts`) returns the languages (Arabic first) or `null`,
  and `null` shows "coming soon" (`SessionComingSoon`) and opens nothing. `resolveExplanationLanguage(stored, locale, available)`: one language → it; two → the stored choice if available, else the interface language.
  The stored choice is written only by the student's own pick (`chooseLanguage`). Catalog, course and chapter pages say nothing about language or Pace (owner's decision).
- **Plan access** (ADR 0007, `lib/allowance/`): `GET /me/allowance` gives the Plan's scope (`free-chapter`, `one-course`, `all-courses`), its Course and Term end; nothing counts minutes, Sessions or Course slots. `chapterAccess` (`rules.ts`) is the only decision: a Chapter is open when it is the Free chapter (`chapter.free`, set by the backend: the Course's lowest-numbered published Chapter) or the Plan covers the Course, locked otherwise, `unpublished` while not published.
  An unlimited account (an admin with two-step verification) opens any Chapter, published or not. If the Allowance cannot be read, a published Chapter counts as open and the backend refuses (`403 CHAPTER_LOCKED`), which returns the student to the course page.
  **No enroll step:** the course page has no enroll button, and the backend adds the Enrollment when a Session opens. A student who holds the Course can remove it (`enrollment-mutation.ts`); `/home` lists the held Courses. A locked Chapter's button goes to `/plans?course=<course id>` (`lib/plans/course-param.ts`: `PLANS_COURSE_PARAM`, `plansHref`); the plans page (#129) and the payment page (#130) read the Course from that parameter.
- **The finals offer** (ADR 0021 in the workspace repo, web ticket 129). `/plans` and the landing's pricing section show the same `PlanCard`s from `GET /plans`: Free (the first Chapter of every Course and the Free cap per 30 days, from the Plan's `liveAnswers.cap`), Single course and All courses (titled in full, "كل المواد المتاحة + أي مادة نضيفها", the highlighted card). A paid card shows the launch price, the struck-through price (`comparePriceHalalas`) beside it and "حتى نهاية الفاينل" under it, every time; prices include VAT. Everything comes from the backend's Plan data (price, struck-through price, `scope`, `featured`), so a changed price changes the cards with no web change; the card's wording is chosen by `scope` (`PlanCard.scope.*` in `messages/`). A paid Plan's Live answer cap is never shown on these pages (only the Terms' fair-use section states it). **Arabic terms** (owner, 2026-12-15, replacing the earlier "never say month" rule): Arabic copy calls Live answers «الأسئلة» («سؤال»; 3 to 10 take the feminine form) and the Period «الاستخدام الشهري» or «شهريًا» (the Free card says «10 أسئلة شهريًا»); never «إجابات حيّة / مباشرة», «الدورة» or «الفترة». English copy is unchanged. No comparison table (no Plan limits minutes, Sessions or Courses). When the backend lists no paid Plan (the Term has ended) both places show the Free card and "the next term's offer opens soon" (`Plans.noPaidPlans`, `Landing.Sections.pricingNoPaid`). No page promises a payment method or a renewal: the offer is one payment by bank transfer, arranged with customer service on WhatsApp, valid until the end of finals; `offer-copy.test.ts` searches both locale files and the FAQ data for mada, Apple Pay, card, gateway, renewal and cancel-anytime copy. The `/refunds` page and the settings invoices pages are gone, with their messages, footer link and sitemap entry; no page speaks of a refund guarantee or credit towards next term.
- **A paid card's destination is the payment page, with the Plan and the remembered Course in its URL:** `/checkout?plan=<plan id>&course=<course id>` (`course` only when the student came from a locked Chapter: `/plans?course=<course id>` → every card). The names are `CHECKOUT_PLAN_PARAM` (`plan`) and `PLANS_COURSE_PARAM` (`course`), built by `checkoutHref` (`lib/plans/course-param.ts`). A guest's paid card goes to `/join?next=<that URL, encoded>` (`signUpThenCheckoutHref`), so sign-up ends on the same payment page.
- **The payment page** (`/checkout`, ADR 0021, web ticket 130) has no gateway: the student transfers the price to Becan's bank account, sends the receipt to customer service on WhatsApp, and staff activate the Plan. `page.tsx` (server) shows the Plan, the price with the struck-through price, "until the end of finals" and "VAT included" (the `PlanCard` messages); `payment-panel.tsx` (client) holds the Course choice (Single course only, from the published Courses; `?course=` preselects it, an unknown or unpublished id is ignored), the three numbered steps (no promise of how long activation takes), four bank rows with a copy button each (the confirmation "تم النسخ" / "Copied" shows on the row in a `role="status"` region; the IBAN is shown grouped in fours and copied without spaces) and the page's one amber button, a `wa.me` link whose prefilled message names the Plan, the Course ("name (code)", Single course only) and the Account's email, in the page's language. With Single course and no Course chosen the bank rows and the button are not rendered. The page needs a signed-in student: a guest is redirected to `/join?next=…` (the same Plan and Course); an unknown Plan, the Free Plan or a paid Plan the backend no longer lists is a `404`; a student already on Single course who opens All courses sees the normal page (WhatsApp settles the difference). **The bank details are placeholders** (`BANK_DETAILS` in `lib/data/support.ts`, every value marked "PLACEHOLDER" or all zeros): the owner replaces them before launch and nothing else changes; `lib/data/support.test.ts` checks the shape of the real IBAN (`SA` + 22 digits) and account number. The card form, the payment-method list and `/checkout/result` with its states are gone.
- **The settings Plan page** (`/settings/subscription`, ADR 0021, web ticket 131) shows what the Plan gives and nothing else: the Plan's name, then **Free**: "N of 10 Live answers left" (`liveAnswers.left` of `cap`, Extra Live answers included, only when `countShown`), the date the count comes back (`resetsAt`) and one button to `/plans`; **Single course**: the Course's name (from the catalog; the line is left out when the catalog cannot be read) and "valid until the end of finals: <Term end>"; **All courses**: the Term end only. A paid Plan shows no count, no cap and no button. The minutes, Sessions and Courses rows, the renewal date and the paid-plan panel (payment method, cancel renewal) and `lib/data/billing.ts` are gone, and `offer-copy.test.ts` now searches every namespace. A newly activated Plan shows at the next page load (the Allowance is read with `no-store`); there is no notification.
- **Forms** (`lib/forms/`): contact and request post JSON to their route, which forwards to a public Google Form. The field ids are in `contact-form.ts` and `request-form.ts`: editing a question in Google changes them, and every submission is rejected until updated.
  `spam-guards.ts`: a hidden field, three seconds minimum, five per ten minutes per address (in memory).
- **Sign-in:** email and password, Google (`lib/auth/google.ts`) and the admin's second step (`two-factor.ts`). `src/proxy.ts` sends a visitor with no session cookie from `/home`, `/session` and `/settings` to sign-in (pages verify on the server).

## 2. The session screen

- **Opening** (`session-view.tsx`, `lib/session/`): the open screen → `chapter-files.ts` (stage module, fonts, `chapter.json`) → `POST /api/v1/sessions` (`open-session.ts`) → `createSession` of `@becan/player` (`play-session.ts`) → greeting.
  `POST /sessions` opens (or continues) the Session and adds the Enrollment, so it is sent only after the files are ready and the student has pressed. In idle time after mount (not with `saveData`) the screen warms the stage module, its fonts and `chapter.json`;
  the warm-up and the press share one promise per resource, and a warmed `chapter.json` is reused for one minute (`CHAPTER_FRESH_MS`). Every timeout of the open and write paths is in `timeouts.ts`; Base content's own loads are bounded by the player (bcn-stage 0.12.0: 15 s for a JSON file, 30 s for an audio file or a stall) and end in the connection-lost state with "try again".
  A `ChunkLoadError`, or a timeout of the stage module or its fonts twice in a row, makes the next press reload the page (`isPoisonedChunk`, `needsPageReload`). `409 LANGUAGE_NOT_AVAILABLE` shows the failure state and the next press reloads (the page's availability was stale).
- **Core and screen:** `startSessionCore` (`lib/session/session-core.ts`, no React) builds the core and tears it down in reverse; `useSessionCore` binds it and rebuilds it in place on "try again" from the last point reached. `useSessionScreen` builds one `SessionScreen` (`session-screen.ts`) and `session-layout.tsx` only arranges it. `phaseOf`, `isSpeaking`, `sameScreen`: `lib/session/screen-snapshot.ts`. The bar's buttons, tones and actions: `situationOf` (`situation.ts`) read by `useSituation` (`session-controls.tsx`).
- **Three arrangements, one tree** (`use-session-layout.ts`, `src/styles/session-layout.css`): `compact` (under 64rem, or any portrait screen), `wide` (from 64rem and landscape) and `board` (a phone on its side, or the full-screen button, `boardExpanded`).
  A CSS grid of named areas places the parts, so rotating or resizing never remounts the stage frame or the slides viewer. `compact` and `wide` are Tailwind variants (the server renders them before the press); `board` is the `data-board` attribute.
- **Stage:** the svg is created once (`createStageSvg`) and appended to its frame; the engine writes its own class on the svg, so border, radius and size sit on a wrapper `div`. Taps go to the engine with screen coordinates (`handleTap`, `tapAt`).
- **Controls bar** (`controls-bar.tsx`): the same buttons in all three arrangements, with one "Ask" button (opens the chat panel and focuses its box: that focus is the intent that stops the explanation, ADR 0003) and at most one amber button at a time.
  Situation buttons wrap to a second line when they do not fit (`use-stacked.ts`).
- **Index** (`session-outline.tsx`): a fixed column plus a floating panel on `wide`, a Radix bottom sheet on `compact` and `board`. Topics of other lessons are fetched once (`use-lesson-topics.ts`).
  The Pace menu comes from `snapshot.paces` (`offersPaces`: two or more; with one Pace there is no button).
- **Ask** (`ask-flow.ts`, `tutor-link.ts`, `tutor-room.ts`, `room-contract.ts`; UI `ask-chat.tsx`, `ask-composer.tsx`, `chat-panel.tsx`): the room opens only when the student shows intent (focus or send) and the tutor joins under the room contract (architecture §6.3).
  Typed and spoken questions, an acknowledgement clip (`ack-clip.ts`), messages delivered in the order their streams opened (`ordered-delivery.ts`), live answers drawn on the stage, and a cap (`AskState.blocked`: the box disables, the reason shows, "Continue" resumes).
  The microphone is live only between `open` and `send`/`cancel`, captured anew for each question. The box takes at most 1,000 characters (`QUESTION_MAX_CHARS`, counted in code points: `capQuestion`).
  When the agent leaves or the room drops (`TutorLink.onGone`), the core's `tutorGone()` ends a playing answer as interrupted (Session time stops counting it) and a question still waiting for its first reply fails at once. Front-door commands (jump, repeat, continue, pause, pace) run in the core; this app shows a chat line for each, plus the end confirmation (`end-session-dialog.tsx`).
- **Live answer count, warning and cap** (ADR 0021, web ticket 131; rules in `lib/session/live-answer-notice.ts`, drawn by `live-answer-notice.tsx` under the question box in the chat panel). The Session-open reply says whether the count is shown and the warning threshold (`opened.liveAnswers.countShown`, `warnAt`); the Allowance read by the page gives `resetsAt` (`SessionView`'s `liveAnswersResetsAt`; null when it could not be read, and the message then has no date). `left` is the core's count (`snapshot.liveAnswersLeft`).
  **Free** (count shown): "N Live answers left this Period" in English and «باقي لك N أسئلة من الاستخدام الشهري» in Arabic, while any are left, never a warning. **Paid** (not shown): never a number; one warning, "للعلم، اقتربت من حد الاستخدام العادل في باقتك" / "Heads up: you're close to your Plan's fair-use limit.", from the moment `left <= warnAt` (the tutor speaks it at `left == warnAt`; a Session that opens already below it shows the warning too), dismissible with ×, and once dismissed it does not return in that Session. **At the cap** (`AskState.blocked === "live_answers_used_up"`, from the count or from a refusal) the box, mic and Send stay disabled and the Base content keeps playing; Free says the Period's free Live answers are used («خلصت أسئلتك المجانية من الاستخدام الشهري»), with the date they come back and a button to `/plans?course=<id>`; paid says the fair-use limit is reached ("وصلت إلى حد الاستخدام العادل في باقتك. يمكنك متابعة الدرس.") with a WhatsApp customer-service button (`whatsappHref`). No Live answer text says "this session". The other refusal that blocks asking, `session_closed`, is still said by the Ask status line; `grant_spent` no longer exists (ADR 0021, bcn-stage 0.12.0).
- **Slides** (`slides-pane.tsx` → `slides-pdf.tsx` with `slides-strip`, `slides-panel`, `slides-card`, `slides-zoom`): the file is `{origin}/courses/{course}/ch_{n}/base/sources/{file}` from the page's own origin. "Explain slide" (`explainTarget`) appears on the student's own pick only.
- **Time and progress:** the device counts the Session's seconds and sends a heartbeat every 30 seconds (`session-time.ts`, `session-time-client.ts`) for Insights only: no Plan limits time (ADR 0007), the reply is `{ state }` and the screen shows no time left. The client passes the backend's `{ state }` straight to `reportHeartbeat` (bcn-stage 0.12.0 dropped `secondsLeft` from `HeartbeatReply`). A Session ends only three ways: `idle` (the core's end event, then `end` is sent), `superseded` and `closed` (from the heartbeat reply, no `end`); there is no `time-up` phase, no `time_up` end reason and no `grant_spent` handling. Leaving the page sends a `keepalive` heartbeat, never `end`.
  Audio the platform stopped (a call, another app, headphones) shows paused with Play, as the student's own pause; audio that is not advancing shows the loading state, then the connection-lost bar after 30 s (the player's clock, read from the snapshot alone).
  `progress.ts` saves `PUT /me/progress/:course/:chapter` and `PUT /me/pace`. When the network returns the disconnection bar recovers by itself, except during a discussion (`use-recover-on-return.ts`).
- **First-Session tour** (`session-tour.tsx`, `lib/session/tour.ts`): three cards, once per student per device (`localStorage`); it starts no audio and no discussion.
- **Code that loads late and fails** (`lateImport`, `LateLoadError`, `LateLoadFailed`): the room contract schema at Session start, `livekit-client` at the first question, the slides viewer. The student sees `Session.connectionFailed` with a reload button (`Session.retry`).
  The page never reloads itself in the middle of a Session.

## 3. Reads from the backend, outages and loading

- `readBackend` returns a typed result and never throws. **An outage** (no connection, an invalid response, `5xx`, `408`, `429`) is not "not found", "signed out" or "empty": the page throws `BackendUnavailableError` and `error.tsx` shows a retry.
  An explicit answer (`404`, `403`, `409`…) is the page's to interpret. Helpers in `lib/backend/backend-outage.ts`: `readOrNull(r) ?? notFound()`, `readOrThrow`, `ignoreOutage` (an optional read), `markHandled` (a read started early that an earlier branch may never await).
- `getAccountFromHeaders` (`lib/auth/session.ts`) throws on an outage: "no session" is only `200` with a `null` body or `401`. With no session cookie there is no call (`hasSessionCookie`); independent reads start together.
- A server read to a rate-limited endpoint forwards the student's address (`studentHeaders`); otherwise all visitors share one bucket (the backend must also trust the proxy's forwarded address, or it falls back to the same shared bucket).
- **Deliberate degradations** (the screen works without the read): enrollments on `/c/[code]` (no remove button), allowance on the course and Session pages (published Chapters count as open), the account on `/courses`, institutions (`/join`, `/settings/account` show a retry), `/request`'s courses, plans.
  **Open:** `/settings/delete` reads a paid plan as free during an outage (no warning).
- **Skeletons** (`skeleton.tsx`): `/courses`, `/c/[code]`, `/home`, the Session, `/settings/{account,subscription,delete}`; none for `/plans` and `/checkout`, on purpose.
  The layouts of `/c/[code]` (`notFound()` for an unknown course) and `/courses` (`readOrThrow` of the list) decide before the skeleton leaves, so those statuses are real `404` and `500`. The Session page decides in the page: an unknown or unpublished Chapter answers `200` with the `404` screen in the stream,
  and a locked Chapter is a redirect to the course page in the browser (behind the account gate, so no crawler sees it). **The Session skeleton copies `TopBar`'s classes and the open screen's column in `session-view.tsx`; change either and change the skeleton** (no test ties them).
- `[locale]/error.tsx` and `global-error.tsx` are the error screens; `global-error` renders its own `<html>`, loads its messages with `next/dynamic`, and shows `LastResort` (a two-language reload button) while that loads or if it fails.

## 4. Messages per segment

The server reads the whole message file; the browser gets only what client components read. `src/i18n/segments.ts` lists, per route segment, the namespaces it adds over its parent's; a segment whose client components read a namespace has a `layout.tsx`
wrapping `children` in `<SegmentMessages scope="…" locale={locale}>`. The nested provider **replaces** its parent's messages. When a client component starts reading a new namespace, add it to the lowest segment covering every route that renders it.
`src/i18n/segment-messages.test.ts` (scanner `message-readers.test-helper.ts`) fails both ways (read but not declared, declared but not read) and reports any `useTranslations` form it cannot follow. A `layout.tsx` must not render a client component that reads outside the shared namespaces (it sits above its own provider). The root 404 has its own list, `ROOT_NOT_FOUND_NAMESPACES`.

## 5. Static pages and SEO

- `pnpm check:static` (after `pnpm build`) fails when a static page became dynamic or the other way round (lists in `scripts/check-static.mjs`: 10 static pages × 2 languages, 13 dynamic routes). The landing and `/request` revalidate every five minutes.
- `robots.ts` and `sitemap.ts` take the origin from the request headers (`lib/seo/origin.ts`; `x-forwarded-proto` is not read: Next fills it in). Which paths are listed and why: `lib/seo/sitemap-paths.ts`, guarded by `sitemap-paths.test.ts`.
  Known limit: `/plans` is listed and answers `200` with an error card during an outage.

## 6. Design system, in short

- `src/styles/tokens.css` has four blocks, the last wins: `:root`, the "Approved 2026-08-19" block, `[data-theme="dark"]`, `[data-surface="session"]` (a neutral grey scale for the Session only). **No colour value outside `tokens.css`** (except `#fff`/`#000` in SVG masks); `pnpm check:identity` enforces it.
- Shared pieces: `src/components/becan/` (`kit.tsx`, `doc-page`, `skeleton`, `quota`, `course-card` for `/courses` and `/home`, `plan-card` which owns every plan destination). Use `Marked` for any highlighted word.
- Fonts (`src/app/fonts.ts`, `next/font/google`): IBM Plex Sans Arabic for body, El Messiri for headings (`font-display`, **never inside the Session**). The chalkboard is a real image in `public/board/`.

## 7. Deliberate deviations (do not fix)

All were requested by the owner.

| # | Deviation | Against |
|---|---|---|
| 1 | The Session floor is a neutral grey scale | "the ground is tinted with aubergine" |
| 2 | An olive family of five shades | not in the identity palette |
| 3 | White and grey surfaces with shadows | the identity has no shadows |
| 4 | El Messiri for headings | "no other font, no pairing" |
| 5 | Latin digits 1 2 3 | the Session brief writes ١٢٣ |
| 6 | End-Session is a chevron in the top bar | pattern 10: Session controls in the bottom third |
| 7 | 11px labels under the bottom bar's buttons (`compact`) and an index button in the `wide` column | other Session text is at least 12px |
| 8 | The full-screen board button, the sheets' handle and × at the top of the screen | pattern 10 |
| 9 | `global-error.tsx`: fixed two-language text (`LastResort`) | no fixed student-visible text in components (it must work when the messages failed to load) |
| 10 | The landing's rotating words carry an emoji (`aria-hidden`), and the brick-coloured headline carries text (3.07:1, passes only because it is large) | `CLAUDE.md`: no emoji; brick never carries text |
| 11 | The landing's amber action "pick your course for free" repeats in four places (hero, fourth card, how it works, capture strip) | one amber button per screen |
| 12 | The dashboard shows only courses and progress | the brief |
| 13 | The All courses card is titled "كل المواد المتاحة + أي مادة نضيفها" and says "every chapter of every course" (landing and `/plans`) | `CLAUDE.md`: no claim of completeness on the landing. The ticket (web 129) fixes this title for the owner's offer; "available" is the qualifier |
| 14 | Each of the three plan cards shows its price at the same large size, and the featured card's badge slot (empty today) is amber | the brief's "one prominent number" and "amber only on clickable elements". The price is the card's one number, as in the earlier cards; the badge is the earlier card's own and the backend sends none |

## 8. Pitfalls that still apply

**Next.js, build and tests**
1. **`retry()` exists on error boundaries since Next 16.3.0** (stable; it refetches and re-renders the children). `reset()` still does not refetch. The error screens use `useRetry` (`components/becan/use-retry.ts`): `router.refresh()` plus `reset()` in one transition. Moving to `retry` is open (section 9).
2. **Only an explicit language choice is saved** (ADR 0002): `localeCookie: false` and `localeDetection: false` together (either alone lets next-intl write the cookie); the switcher writes `NEXT_LOCALE`; going back to Arabic passes through `/ar` and the proxy strips it, so never treat `/ar` as unprefixed.
   Every static page calls `setRequestLocale` (page and layout may render independently).
3. `params` and `searchParams` are promises. A fresh checkout has no `.next/types`: run `pnpm exec next typegen` before `pnpm type-check`; `typegen` and `build` need `BACKEND_URL` and `CONTENT_CDN_URL`.
4. **A `NextIntlClientProvider` not given `messages`, `timeZone`, `now` and `formats` reads the request config and makes every static page dynamic** (`not-found.tsx` passes all four; `not-found.test.tsx` guards it; the nested provider is a client component for the same reason).
   If the build table turns all `ƒ`, start there, then at any `headers()` or `cookies()` in a layout or shared component.
5. **Dotted unknown paths** (`/nope.txt`, `/foo.bar`) skip `proxy.ts` and reach `[locale]`. `[locale]/not-found.tsx` takes its locale from `params`, and `generateMetadata` in `[locale]/layout.tsx` must never call `notFound()`, or they answer `500`.
   After touching the 404 path, `curl -s -o /dev/null -w "%{http_code}"` `/nope.txt`, `/foo.bar`, `/foo.bar/terms` on `pnpm start` (only a production server shows it).
6. A page that must stay dynamic reads the request unconditionally: `/checkout` reads `searchParams` before any `return`, or a build with the backend down prerenders its error card.
7. After a `loading.tsx` skeleton leaves, the status is fixed at `200`: `notFound()` or an error then is `200` with `noindex`, and `redirect()` becomes a browser redirect. Decide what must stay `404`/`500` in a `layout.tsx` above the boundary.
8. `fetch` with `revalidate` serves the stale copy when the refresh fails: to test an outage, restart after `rm -rf .next/cache/fetch-cache`. Importing `messages/*.json` in a client component adds both languages (134 KB raw) to every page.
9. `next/font/google` falls back silently when Google is unreachable at start-up: the site looks re-fonted with no source change. Measure one text in three font families from a `canvas`; equal widths mean one fallback for all. Fix: `rm -rf .next` and restart with the network up.
10. ESLint ignores `.agents` and `.claude`. `react-hooks/set-state-in-effect` is on: derive during render, use `useSyncExternalStore`, or set state in a callback; to act when an element mounts use a callback ref.
11. **Chunks that fail to load (Turbopack, Next 16.5.1):** the runtime retries a failed chunk once and then forgets it, so a rejection no longer stays cached for the page's life (16.1.1 did). The retry has already failed when the error reaches us and a deploy removes the old chunks (Hobby plan),
    so recovery stays **a reload on the student's click** (`LateLoadFailed`; at the press `isPoisonedChunk` reloads at once, and the warm-up slot in `chapter-files.ts` keeps a `ChunkLoadError` instead of importing again). A slow chunk still arriving is a pending promise, so a second attempt joins it: only two timeouts in a row reload the page.
12. `AbortSignal.timeout` ignores `vi.useFakeTimers`: every timeout on the open path is `timeoutSignal` (`AbortController` + `setTimeout`), kept alive until the body is read. An unconsumed `mockReturnValueOnce` leaks into the next test.

**CSS and layout**
13. `transition-[width]` sticks: do not transition `width` or `flex`. Breakpoints are in `rem` (`--breakpoint-xl: 70rem`). Two equal-priority classes on one element: Tailwind's order wins, not yours, including sizes. Build the class conditionally, or make it an option (`TypedHeadline` has `size`).
14. Text inside `[data-surface]` inherits the `body` colour: pin `text-ink` on the wrapper. Never compute `new Date()` at render (server and browser differ and hydration breaks; `maintenance/page.tsx` fixes the hour). Static entrance animations are CSS with `animation-fill-mode: both` (Motion writes `initial` into the server HTML and hides the content until JavaScript runs); `prefers-reduced-motion` zeroes duration and delay (`globals.css`).
15. `compact` and `wide` are written twice: `@custom-variant` in `globals.css` and `MEDIA` in `use-session-layout.ts` (`use-session-layout.test.tsx` compares them). Keep both in `rem`. `wide` needs landscape: a tall window wider than 64rem is `compact` on purpose.
16. `session-layout.css` is outside the cascade layers and beats every Tailwind utility on the same element: leave no variant utility (`wide:`, `board:landscape:`) for the same property on an element with a `session-*` class.
    Keep `compact` comma-separated: `@media not ((A) and (B))` compiles to a nested form some browsers drop. `@theme inline` does not write `:root`; in plain CSS use `--theme(--container-session-column)`.
17. **The audio clock does not drive React state.** The core emits a snapshot every frame; `startSessionCore` writes the position to the `ProgressFeed` (the progress line moves with `scaleX` outside React) and passes the screen a snapshot only when what is seen changed (`sameScreen`). Nothing that follows the position enters state or a `key`.
18. The stage svg is created once and moved, never remounted (a remount loses the drawing and replays the greeting); the slides `Document` stays the same instance in every shape. The chat sheet on `compact` is not a Radix dialog: what it covers is `inert`, and it is never removed from the tree.
19. `viewport-fit=cover` is on the Session route only (`export const viewport` in its `page.tsx`): other pages do not pad for the safe area. The `env(safe-area-inset-*)` values are physical: for both sides `px-[max(env(safe-area-inset-left),env(safe-area-inset-right))]`,
    for the bottom `pb-[max(<minimum>,env(safe-area-inset-bottom))]`; never pair them with `ps-`/`pe-`.
20. **A measured element that can be remounted goes in state** (`ref={setElement}`, a stable function) and in the effect's dependencies, not in a fixed `useRef`: a `ResizeObserver` stays on the detached old element and reads width 0 (`use-stacked.ts`).
    A hook that returns refs inside an object hides them from the React Compiler: return a function that reads the ref. A `useSyncExternalStore` whose `getSnapshot` returns a new object each call loops forever.
21. In RTL, `start-1/2` with `-translate-x-1/2` flips against the translate: centre with an `absolute inset-x-0` wrapper and `justify-center`.
22. `--bcn-ink-3` is for borders, not text. Format dates and numbers with `calendar: "gregory"` and `numberingSystem: "latn"` (`ar` gives Hijri dates and Arabic-Indic digits in some environments).
23. Never move focus with `requestAnimationFrame` (a hidden browser pane runs none); use a callback ref.

**Session behaviour**
24. Where focus goes when what holds it disappears: `focus-fallback.ts` keeps two orders on purpose (`AFTER_PANEL`: "Ask" then "Pause"; `AFTER_TRANSIENT`: "Pause", "Ask", "Slides"). When the chat panel folds on its own with focus inside, `useHeldInside` (`use-session-panels.ts`) moves focus to "Ask" then "Pause";
    it knows focus was inside from the last `focusin`, and `focusout` clears that only if the element is still in the page and focusable, checked in a microtask (Chromium fires `focusout` on an element being removed or disabled).
    Known: "Send" disables on the student's own send while focused, so focus falls to `body` until the panel folds (sending with Enter in the box does not).
25. The transcript scrolls to the end with a `ResizeObserver` (`AskTranscript`), not an effect reading `scrollHeight` (a forced layout at every reply). The chat sheet rises over the keyboard with `--keyboard` (from `visualViewport`), written on the element.

## 9. Decisions still open

- **Error screens: `retry` or `router.refresh()` + `reset()`?** Next 16.5.1 has `retry` on `error.tsx` and `global-error.tsx`; moving to it removes `useRetry`. Not done: it changes both screens, and `next dev` may render `global-error` without `reset`.
- **The landing:** restrict the repeated amber button (deviation 11) or record it as approved; the 3D Becana in the hero is an asset or a recorded absence; the private-tutor price anchor was dropped with the finals pricing section.
- **Before launch, outside the code:** the real bank details (`BANK_DETAILS` in `lib/data/support.ts`, placeholders today); the four legal texts need a lawyer (`/terms`: age and usage limits and the fair-use section, which is the owner's draft of the paid caps: 100 Live answers for Single course and 150 for All courses until the Term end; `/privacy`: 24 hours for voice, 30 days for deletion, PDPL rights, and its payment-data lines, rewritten for a bank transfer); whether tax records are kept at all now that there are no invoices (`Settings.Delete.keptInvoices` and the privacy policy's "invoice records" line still speak of them); the real last day of finals (the backend's placeholder Term end);
  the response times on `/contact` (two hours on WhatsApp, one business day by email); the landing's student testimonials, which are rewordings: copy them word for word from the original chats and check they do not contain the old name "Sanad".
- **A real payment gateway:** the server creates the payment and changes the plan, a result page that reads the outcome from the server, invoices from the server, and real cancel and resume calls. Today staff activate a Plan by hand after the receipt arrives on WhatsApp.
- A cross-device "tour seen" flag needs an account field (`lib/session/tour.ts` is the one place to replace).

## 10. Running and verifying

```bash
pnpm dev          # next dev on port 3001
export BACKEND_URL=http://localhost:3000 CONTENT_CDN_URL=https://bcn-test.b-cdn.net   # placeholders are enough for typegen and build
pnpm install --frozen-lockfile && pnpm exec next typegen && pnpm lint && pnpm type-check && pnpm test && pnpm build && pnpm check:static
pnpm check:identity               # no explicit colours or physical-direction utilities in src/ (CI runs it)
pnpm update-stage <version>       # move the vendored bcn-stage release, then run the sequence above
```

Node comes from `.nvmrc`.
