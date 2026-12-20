@AGENTS.md

> **Start from [docs/STATE.md](docs/STATE.md)**: the state of the project, what is built and what is left,
> the deliberate deviations from this document, and the technical pitfalls found so far.
> The dated change notes of 2026-08 to 2026-12-09 are in [docs/archive/](docs/archive/README.md).

# Becan (بيكان)

An Arabic-first (RTL) web product that explains a university course to the student by voice, through an
interactive board the agent writes on while it explains, and then asks the student questions to check that they understood.

Name on the interface: **بيكان / Becan** · Tagline: **Becan. You Can**
The student **never uploads content**: the material is already there and the student only picks it.

## Language of the code (the owner's rule, 2026-12-15)

**Comments and text that only a developer reads are written in English.** That covers comments in every source, config,
CSS, script and workflow file, thrown error messages, assertion messages, test titles and script output.

**What stays Arabic:**
- `messages/` and any page content a student sees (for example `src/lib/data/faq.ts`, and the fallback text in `global-error`).
- Arabic text that tests use as input or as expected output.
- A quoted piece of interface text inside an English comment, where the comment is about that text.
- Arabic that is part of how the code works (for example the letter classes in a normalization regex).
- Documents outside this rule: `docs/`, `GLOSSARY.md`, `.claude/agents/` and `.claude/skills/`.

A comment that records a reason, a pitfall or a deliberate deviation says so in full; a comment that only restates the code beside it is
not written. There is no lint rule or CI check for the language: reviewers hold the line.

## Stack
Next.js 16 · TypeScript · Tailwind 4 · Motion (the `motion` package, imported from `motion/react`; it is **not** `framer-motion`)
· Radix (`radix-ui`) for behaviour only · bcn-stage (the session core and the Stage, bundled in `vendor/`) · Bunny CDN · Langfuse · pnpm

## Project structure (after the merge, 2026-09-14)
The project is a merge of two references kept in `ref/` (git-ignored, so absent from a fresh clone): **`becan-design`**
is the source of every look, and **`old-sanad`** is the source of the session engine. When in doubt about a look, go back to the first; about agent behaviour, to the second.

| Path | Contents |
|---|---|
| `src/app/[locale]/` | Every screen (one folder per route, with its `*-view`, `loading`, `error` and tests; `checkout/` is the card payment page: `page` on the server (reads and decides) with `checkout-view` (the two-column layout, steps and placeholder), `order-summary` (the dark summary: Plan, Course, money rows, the total), `course-picker` (the inline Course search, with `lib/courses/search`), `coupon-panel` (the discount code field and Remove), `payment-form` (Moyasar's Payment Form), `notice` and `step-heading`, and `checkout-document` (the policy's whole-document guard); `checkout/result/` reads what became of a Payment from the backend and shows each state, with `paid-celebration` and `confetti` for the paid one) · `_home/` holds the landing-page sections and their demo session (`session-demo`). A file beside a route that is not a route has a plain name (`settings/shell.tsx`); a `_name/` folder only where a plain folder would read as a route segment |
| `src/app/api/forms/` | `contact` and `request`: the two form endpoints that forward to Google Forms; outside `[locale]`. There is no Langfuse route here |
| `src/app/` (root files) | `layout` · `fonts` · `global-error` (+ `global-error-content`) · `not-found` · `robots` · `sitemap` · icons |
| `src/proxy.ts` | The Next.js proxy (middleware): locale routing, the `NEXT_LOCALE` redirect, and the redirect to sign-in for `/home`, `/session` and `/settings` when there is no session cookie (a quick check; pages verify the session on the server), and the payment pages' own Content Security Policy with a nonce (`lib/checkout/checkout-policy.ts`) |
| `src/i18n/` | `routing` · `navigation` · `request` · `direction` (`directionOf`: the direction of the interface or explanation language) · `localized` (`Localized` text records) · `segments` + `segment-messages` + `messages-scope` (which message namespaces each route segment ships to the client) |
| `messages/` | `ar.json` · `en.json`: one key tree |
| `src/components/becan/` | The design kit: `kit` · `icons` · `logo` · `becan-face` · `becan-morph` · `doc-page` · `skeleton` · `typed-headline` · `retry-button` (the retry after a failed server read) · `plan-card` (the finals-offer card, shared by `/plans` and the landing) · `faq-item` · `course-card` · `subject-icon` (cards shared by more than one route) · the site chrome (`site-menu` · `site-account-link` · `language-switcher` · `arabic-version-link` · `support-button` · `offline-bar` · `viewer-swap`) · `use-interface-language` · `use-retry` |
| `src/components/auth/` | Shared pieces of the auth screens: `auth-card` · `password-field` · `google-button` · `banned-support-link` · hooks `use-auth-return` (where to go after sign-in) · `use-google-redirect` · `use-has-password` · test support: `auth-rig.test-helper.tsx` (the fake `authClient`, account and router the auth form tests share) |
| `src/components/direction-provider.tsx` | Radix `Direction.Provider` fed from the interface language |
| `src/components/session/` | The session screen on the session core: `session-view` (the front door: the language choice and the opening) · `session-playing` (`Playing`: the open lesson) · `session-start` (the opening surface and the "coming soon" chapter) · `use-session-core` (`useSessionCore`: binds the core from `lib/session/session-core` to the screen) · `use-session-time` (binds the session clock to the screen) · `use-session-screen` (builds `SessionScreen`; its types and pure functions live in `session-screen`) · `use-session-panels` (chat, slides, outline and the Stage handlers) · `session-layout` (one tree for the five layout classes, `wide`/`tablet`/`phone`/`short-phone`/`phone-landscape`, and the full-screen `board`, chosen by `use-session-layout`) · `controls-bar` (the bar in every arrangement) and `session-controls` (`useSituation`: labels and handlers over `situationOf`; and the shared buttons) · `checkpoint-inputs` (the Checkpoint's `ChoiceButtons` and `NumberAnswer`) · `session-outline` (the outline: a column, a floating panel or a sheet) · `sheet-grab` (the sheets' handle and header; its hook is `use-sheet-drag`) · `chat-panel` · `ask-composer` (the composer, the recorder, the status line and its permanent announcer) and `ask-chat` (the transcript; + `first-sentence`; the hook is `use-ask-state`) · `live-answer-notice` (the line under the question box: the Free count, the paid warning and the reason at the cap; its rules are `lib/session/live-answer-notice`) · `late-load-failed` (the connection-failed message with a reload button, for code that loads late and fails) · `slides-pane` (where the slides are, the message and the lazy load of the viewer) and `slides-pdf` (the feed of every page) with `slide-thumb` (one slide), `slides-sheet` (the phone sheets), `large-slide` and `slides-zoom` (a slide opened large) · `use-feed-scroll` (Following) · `use-size` + `use-near-pages` (measuring and lazy drawing for the slides) · `use-keyboard-inset` (the page above the on-screen keyboard) · `stage-frame` (the frame, the spoken text, the title and the progress line) · `top-bar` · `focus-fallback` (where focus goes when what had it disappears) · `pulse-dot` · `use-recover-on-return` (the disconnection bar recovers on its own when the network returns, except during a discussion) · `language-choice` (choosing the explanation language before opening) · `session-ended` · `end-session-dialog` · `session-tour` · `use-support-hint` · `use-lesson-topics` · `use-reduced-motion` · hooks split out of their components: `use-full-board` (full-screen board, with `session-layout`) · `use-float` (the outline's floating panel) · `use-stacked` (the bar's second line) |
| `src/lib/data/` | Display data: FAQ · support (the WhatsApp number and the reply times) |
| `src/lib/auth/` | The account layer: `client` (Better Auth client, `useAccount`) · `session` / `session-cookie` / `forwarded-headers` (server-side account reading and the headers forwarded to the backend) · `join-mode` + `join-validation` + `phone` · `google` · `two-factor` · `errors` · `cooldown` · `next-path` · `verify-callback` · `types` |
| `src/lib/allowance/` | What the student's Plan opens (ADR 0007): `schema` (`GET /me/allowance`) · `rules` (`chapterAccess`: open, locked or unpublished) · `server` reader · `format` (`planEndsAt`, `formatPlanDate`) |
| `src/lib/courses/` | `schema` (courses, chapters with `free`, availability) · `presentation` (tone and icon of a course card) · `search` (`matchesCourse`, `arrangeCourses`: the one matching of a student's typing, for `/courses` and the payment page's picker) · `server` (`getCourses`, `getCourse`, `getEnrollments`) · `catalog` (`getInstitutions`) |
| `src/lib/backend/` | The one way to call the backend: `client` (`createBackendClient`: base URL and credentials injected, the timeout, JSON and error-body parsing, a typed result that never throws; framework-free) · `browser` (the browser's client: same origin, the cookie) · `read-backend` (the server's client: `readBackend`, `readAuthSession`, with logging) · `backend` (`BACKEND_URL`) · `backend-outage` (how an outage is told apart from "not found"). Every call to the backend goes through it; a caller keeps only its own mapping of the result |
| `src/lib/forms/` | The contact and request forms: field definitions · validation · `*-client` senders · `google-forms` (submission) · `spam-guards` |
| `src/lib/plans/` | Plans and prices: `schema` (price, struck-through price, scope, Term end, Free cap) · `server` (`getPlans`, `getViewer`) · `view` (`PlanView`, `isPaid`, price formatting) · `course-param` (`PLANS_COURSE_PARAM`, `plansHref`: the plans page with the Course in the `course` query parameter; `checkoutHref` and `signUpThenCheckoutHref`: the payment page's `plan` and `course` parameters) · test support: `plan-fixtures.test-helper` (the three seeded Plans) |
| `src/lib/checkout/` | The payment calls and rules: `schema` (quote, started Payment, confirmed Payment) · `server` (`getQuote`) · `client` (`startPayment`, `confirmPayment`) · `form-options` (the form's options, `paymentMethods`, `initiatePayment`) · `apple-pay` (`applePayOffered`: Apple Pay only where the browser has it built in) · `coupon` (the form of a discount code, `codeFromParam`, what a refusal means, `CouponRequest`) · `checkout-policy` (the payment pages' Content Security Policy and `isCheckoutPath`, also read by the proxy and `components/site-analytics`) |
| `src/lib/seo/` | `origin` and `sitemap-paths` (which paths are listed, which are excluded and why) |
| `src/lib/session/` | Framework-free: no React and nothing from `src/components/` (hooks over these live in `components/session/`). `content` (Base content over the network) · `chapter-files` (warming up the Stage, its fonts and `chapter.json` before the press, and loading them at the press) · `timeouts` (every timeout of the open and write paths) · `idle` (idle time and data saving) · `reload-page` (page reload, replaced by the tests) · `late-load` (`LateLoadError` and `lateImport`: code that loads after the page and failed to load, so the screen can offer a reload) · `open-session` (`POST /sessions`) · `explanation-language` (which languages a chapter offers, and the stored choice) · `play-session` (wiring the session and the Stage to the browser) · `silent-wav` · `session-core` (`startSessionCore`: the core and what is created and destroyed with it, in order) · `situation` (`situationOf`: the bar's buttons, tones and actions from the snapshot, as keys) · `live-answer-notice` (`liveAnswerNotice`: what the question box says about the Live answer count, per Plan) · `progress` (the resume point and the pace) · `screen-snapshot` (what changes on the screen from the core snapshot and the progress line, and the explanation state `phaseOf`) · `slides` · `session-time` + `session-time-client` (the session clock on the device and its heartbeat to the backend, ADR 0013; its hook is `components/session/use-session-time`) · `stage-version` (the bundled bcn-stage version) · `tour` · `cdn-origin` · `ordered-delivery` (room text streams delivered in the order they were opened) · "Ask": `tutor-dispatch` (calling the tutor) · `tutor-room` (the LiveKit seam) · `tutor-link` (lifecycle) · `room-contract` · `ack-clip` · `ask-flow` · test support: `live-rig.test-helper`, `snapshot.test-helper` and `fixtures/` (data only). Test-support modules are named `<name>.test-helper.ts` (`.tsx` when it holds JSX) |
| `vendor/` | The bcn-stage release: `becan-stage-<n>.tgz` and `becan-player-<n>.tgz`, consumed through `file:` with no local repository ([ADR 0014](https://github.com/Becan-Learning/becan-workspace/blob/dev/docs/adr/0014-three-repos-and-vendored-stage-releases.md)) |
| `public/stage-fonts/<version>/` | The Stage's fonts (a copy from the bundled release, in a folder named after its version) |
| `src/styles/` | `tokens.css` + `globals.css` (which pulls in `session-layout.css`: where the session screen's parts sit in each layout) |

- Page text lives in `messages/`. **No fixed student-visible text in components** (Arabic or English).
  Navigate with `Link` and `useRouter` from `@/i18n/navigation`; **`next/link` is forbidden**.
- **The session runs on the bcn-stage core, not on an agent:** it is opened with `POST /api/v1/sessions`, then the Base content is played from the network
  (`createSession` from `@becan/player`) and the Stage (`@becan/stage`) draws the Ops on the audio clock, and the comprehension question is run on the device.
  The app provides the buttons, the audio clock and the loader, and saves what the core emits: `PUT /me/progress/:course/:chapter` and `PUT /me/pace`.
  There is no room during the explanation itself: a LiveKit room (`ss_<sessionId>`) opens when the student shows the intent to ask (focusing the input box or sending, W4), and the tutor joins it under the room contract in
  [architecture §6.3](https://github.com/Becan-Learning/becan-workspace/blob/dev/docs/architecture.md). The contract with the backend:
  [backend hand-off](https://github.com/Becan-Learning/becan-workspace/blob/dev/docs/specs/backend-hand-off.md).
- **Pinned versions.** `react-pdf` (`10.5.0`) and `pdfjs-dist` (`5.4.296`) are exact on purpose: `react-pdf` 10.5.0 depends on exactly that `pdfjs-dist`, and the slide viewer resolves the PDF worker from it, so the two move together and only by a deliberate upgrade (`docs/STATE.md`, section 2, "Slides"). `@vercel/analytics` had no recorded reason and uses a caret range.
- **bcn-stage is consumed from `vendor/` only** (no local path and no `pnpm link`). To upgrade: `pnpm update-stage <version>`, then `pnpm lint && pnpm type-check && pnpm test && pnpm build`.
- **Base content** comes from `CONTENT_CDN_URL` (next to `BACKEND_URL`): JSON files go through the `/cdn/courses/*` rewrite (every Chapter file starts with `courses/`; anything else under `/cdn` is not proxied) in `next.config.ts` because the zone does not send CORS headers for them, and audio and images are fetched directly. A published chapter with no `base/chapter.json` shows "coming soon" and no session can be opened for it.
- **Radix for behaviour only** (focus trap · Escape · portals), coloured with the tokens. No shadcn look.
  Session dialogs inside the portal set `data-theme="dark" data-surface="session"` again.
- **Session tools the system does not support yet do not appear in the session bar**: no "coming soon" buttons and no faking.
- **The student's voice reaches the agent only through a "Student question"** (the "Ask" button): the mic is muted for the whole session
  and there is no open-mic mode. See [ADR 0003](docs/adr/0003-student-voice-only-through-student-questions.md)
  and [the old contract](docs/agent-contract-student-question.md) (historical reference: the room contract of W6 replaced it, see [STATE](docs/STATE.md), section 2, "Ask").
- **The account comes from Better Auth on the backend** and the web is a client only ([ADR 0004](docs/adr/0004-auth-lives-in-backend-behind-same-origin-proxy.md)); the catalog and enrollment in courses come from the backend ([the spec](docs/specs/courses-enrollment.md)), and the web keeps only display rules.
- Verification: `pnpm lint`, then `pnpm type-check`, then `pnpm build`, then `pnpm check:static` (it fails if a static page became dynamic or the other way round) and `pnpm check:identity` (no explicit colours and no physical-direction utilities in `src/`; CI runs both).

## Identity: locked, do not suggest alternatives
Every colour comes from the CSS variables in `src/styles/tokens.css`.
**Zero explicit colour values (hex/rgb) in any component.**
Font: IBM Plex Sans Arabic. Suggest no other font and no font pairing.

### Three roles that never overlap
- **Stage** = aubergine → backgrounds · large sections · the app floor · headings
- **Action** = amber → **clickable** elements **only**. No headings and no decorative icons
- **Warmth** = walnut → logo · dividers · illustrations. **Never carries text** (contrast 3.07:1)

`--live` green = "happening now" + a correct answer. **Forbidden as an identity colour.**
`--error` wine = errors only. **Forbidden for time or urgency.**
`--aubergine-soft` is forbidden next to `--error` in the same context.

## Direction: from the interface language
The interface language sets `lang` and `dir`: Arabic is RTL (primary, paths with no prefix) and English is LTR under `/en`.
The direction of the layout wrappers comes from the interface language in the path. **Never pin `dir="rtl"` or `dir="ltr"` on them.**

- Logical properties only. In Tailwind: `ms-` `me-` `ps-` `pe-` `start-` `end-`
- **Forbidden:** `ml-` `mr-` `pl-` `pr-` `left-` `right-` and any `margin-left/right` in CSS
- A Latin token inside Arabic text is wrapped in `<span dir="ltr">`, otherwise it flips
- An Arabic token inside English text is wrapped in `<span dir="rtl" lang="ar">`
- Arrows and chevrons mirror with the direction · the clock and the microphone do not mirror
- **English digits (0–9)** across the whole interface. No Arabic-Indic digits

The interface, explanation and content languages are independent. See [GLOSSARY.md](GLOSSARY.md),
[ADR 0001](docs/adr/0001-interface-and-explanation-language-are-separate.md)
and [ADR 0002](docs/adr/0002-arabic-unprefixed-no-browser-detection.md).

## Mobile-first
390px first → 768 → 1120. Touch targets ≥ 44×44px.
`:focus-visible` is visible on every interactive element. `prefers-reduced-motion` is always applied.
Line height for Arabic text ≥ 1.7. Body width ≤ 74 characters.

## The target feeling
**"I've got this under control"** (أنا ماسك الوضع): going from scattered and behind to in control and knowing where you stand.
The test for every element: *does it increase the sense of control?* If not, remove it however beautiful it is.

## The ten Becan patterns: applied to every screen
1. **One prominent number** per screen. No statistics dashboard
2. **The board is written gradually**, in sync with the voice. No line appears before it is spoken
3. **The voice indicator is a calm pulse** (2–3s per cycle) in green, and its text is «يشرح الآن» ("explaining now"), not «جارٍ التشغيل» ("playing")
4. **Real data instead of claims**: course code, university, number of chapters
5. **The student is the subject of the sentence**: «أنجزت 3 فصول» ("you completed 3 chapters"), not «بيكان شرح لك» ("Becan explained to you")
6. **The summary mentions where the student stumbled**, not praise. Zero celebratory emoji. (One exception, by the owner's decision of 2026-12-20: the paid result of `/checkout/result` congratulates the student; still no emoji.)
7. **Urgency is calm amber + an action possible today**. No red alarm
8. **One primary amber button** per screen; the rest are links or outlined buttons
9. **The site is light · the session is dark**. The transition is a 250ms fade, not a flash
10. On mobile **every session control lives in the bottom third** (within thumb reach)

## Rules on tools
- **21st MCP:** for behaviour only (dropdown menus · search with suggestions · dialogs · accessibility).
  Take no colours, typography or layout from it. Recolour any component with the project's tokens.
- **UI UX Pro Max:** ignore the "colour palettes", "font pairing" and "UI styles" modules: the identity is settled.
- **Motion:** only for animations driven by runtime events. Static ones stay CSS.

## Forbidden
- Lorem ipsum. Use the real Arabic text from `docs/design-brief.md`
- Mentioning the coverage range on the landing page, or claiming completeness («كل موادك، كل جامعاتك», "all your materials, all your universities")
- Marketing phrases with no measurable meaning
- The ✨ emoji or "AI magic" language
- `<div onclick>` instead of `<button>`

## Visual direction
- **Very bold typography for headings**: weight 700, negative tracking `-0.03em`. One heading dominates the screen.
- **Large cards** (`--r-lg` / `--r-xl`): one number per card + a round arrow button in the bottom corner.
- Generous space · light borders · almost no shadows in light mode.

### Surface tints: three only
`--tint-aubergine` · `--tint-amber` · `--tint-walnut`: card backgrounds only.
**Never derive a green tint**: green is a state, not a surface.

### The scribble
A handwritten line under one word of the heading · SVG · colour `--warmth` (#916140) · `stroke-width: 4`
(a width of 4 satisfies the rule "walnut is never used thin") · **at most once per screen**.

### 3D: the Becana only
The only allowed asset: **a Becana (بيكانة, the brand mascot) rendered with a warm walnut texture and soft studio lighting**.
Forbidden: generic bubbles · glossy plastic shapes · any colour outside the palette.
- **Lives in:** the landing Hero · section dividers on the site · empty states · success screens
- **Strictly forbidden in:** the session screen · the course page · the daily dashboard
- **Performance:** WebP/AVIF · multiple sizes · `fetchpriority="high"` for the Hero image only · `loading="lazy"` for the rest
- **For the launch:** one Becana in the Hero is enough. The rest of the family comes after launch.

**The governing rule: warmth outside, austerity inside.**
The marketing site is rich and warm. The session is dark and quiet, with no decoration of any kind.

## Agent skills

### Branches & PRs

- **`main` is off-limits.** Only the repo owner touches it. Never check it out to work on, commit to it, push to it, rebase onto it, or merge into it.
- **Every piece of work starts on a new branch cut from the latest `dev`**: `git switch dev && git pull && git switch -c <branch>`.
- **PRs never target `main`.** The base is `dev` by default, or another branch when the situation calls for it (e.g. a stacked PR onto its parent branch). Always pass the base explicitly, since `gh` defaults to `main`: `gh pr create --base dev`.

### Issue tracker

Issues live in GitHub Issues on `Becan-Learning/bcn-web-client` (via `gh`). See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: one `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
