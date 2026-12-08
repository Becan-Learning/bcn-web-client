@AGENTS.md

> **ابدأ من [docs/STATE.md](docs/STATE.md)** — حالة المشروع، ما بُني وما بقي،
> الانحرافات المتعمَّدة عن هذه الوثيقة، والمزالق التقنية المكتشفة.

# بيكان — Becan

منتج ويب عربي RTL يشرح للطالب الجامعي مقرره الدراسي بالصوت عبر سبورة تفاعلية
يكتب عليها الوكيل أثناء الشرح، ثم يسأله ليتأكد أنه فهم.

الاسم على الواجهة: **بيكان / Becan** · الشعار: **Becan. You Can**
الطالب **لا يرفع محتوى** — يجد مادته جاهزة ويختارها فقط.

## الستاك
Next.js 16 · TypeScript · Tailwind 4 · Motion (الحزمة `motion`، الاستيراد من `motion/react` — **ليست** `framer-motion`)
· Radix (`radix-ui`) للآليات وحدها · bcn-stage (نواة الجلسة والمسرح، مضمَّنة في `vendor/`) · Bunny CDN · Langfuse · pnpm

## هيكل المشروع — بعد الدمج (2026-09-14)
المشروع دمجٌ لمرجعين في `ref/`: **`becan-design`** مصدر الشكل كله، و**`old-sanad`** مصدر محرّك الجلسة.
عند الشكّ في شكلٍ ارجع إلى الأول، وفي سلوك الوكيل إلى الثاني.

| المسار | المحتوى |
|---|---|
| `src/app/[locale]/` | كل الشاشات |
| `src/app/api/` | تقييم Langfuse · نموذجا التواصل — خارج `[locale]` |
| `src/i18n/` | `routing` · `navigation` · `request` · `direction` (`directionOf`: اتجاه لغة الواجهة أو الشرح) |
| `messages/` | `ar.json` · `en.json` — شجرة مفاتيح واحدة |
| `src/components/becan/` | عُدّة التصميم: `kit` · `icons` · `logo` · `becan-face` … |
| `src/components/session/` | شاشة الجلسة على نواة الجلسة: `session-view` (شاشة الفتح و`Playing`) · `use-session-core` (النواة وما يُنشأ ويُتلف معها: `startSessionCore` و`useSessionCore`) · `use-session-screen` (يبني `SessionScreen`؛ أنواعه ودوالّه النقيّة في `session-screen`) · `use-session-panels` (المحادثة والسلايدات والفهرس ومعالجات المسرح) · `session-layout` (شجرة واحدة بثلاثة ترتيبات `compact`/`wide`/`board` يختارها `use-session-layout`) · `controls-bar` (الشريط في كل ترتيب) و`session-controls` (`useSituation` والأزرار المشتركة) · `session-outline` (الفهرس: عمود ولوح طافٍ أو ورقة) · `chat-panel` · `ask-chat` · `slides-pane` (الشكل والرسالة) و`slides-pdf` (العارض والاختيار) وأشكاله `slides-strip`/`slides-panel`/`slides-card` و`slides-zoom` و`slide-thumb` و`slides-observers` · `stage-frame` (الإطار والنصّ المنطوق والعنوان وخطّ التقدّم) · `top-bar` · `play-session` · `focus-fallback` (أين يذهب التركيز حين يزول ما كان عليه) · `pulse-dot` · `use-recover-on-return` (شريط الانقطاع يُعالَج وحده حين تعود الشبكة، إلا في نقاش) · `language-choice` (اختيار لغة الشرح قبل الفتح) |
| `src/lib/data/` | بيانات العرض: الخطط · الفوترة · الأسئلة · الدعم |
| `src/lib/session/` | `content` (محتوى القاعدة على الشبكة) · `chapter-files` (تسخين المسرح وخطوطه و`chapter.json` قبل الضغط وتحميلها عنده) · `timeouts` (كل مُهَل مسار الفتح والكتابة) · `idle` (وقت الفراغ وتوفير البيانات) · `reload-page` (إعادة تحميل الصفحة، يستبدلها الاختبار) · `open-session` (`POST /sessions`) · `progress` (نقطة الاستئناف والإيقاع) · `screen-snapshot` (ما يتغيّر في الشاشة من لقطة النواة وخطّ التقدّم، وحالة الشرح `phaseOf`) · `cdn-origin` · «اسأل»: `tutor-dispatch` (نداء المدرّس) · `tutor-room` (درزة LiveKit) · `tutor-link` (دورة الحياة) · `room-contract` · `ack-clip` · `ask-flow` |
| `vendor/` | إصدار bcn-stage: `becan-stage-<n>.tgz` و`becan-player-<n>.tgz` — يُستهلكان بـ`file:` ولا مستودع محلي ([ADR 0014](https://github.com/Becan-Learning/becan-workspace/blob/dev/docs/adr/0014-three-repos-and-vendored-stage-releases.md)) |
| `public/stage-fonts/<الإصدار>/` | خطوط المسرح (نسخة من الإصدار المضمَّن، في مجلد باسم إصداره) |
| `src/styles/` | `tokens.css` + `globals.css` (ومنه `session-layout.css`: مواضع شاشة الحصة في كل ترتيب) |

- نصوص الصفحات في `messages/` — **ممنوع نصّ ظاهر للطالب ثابت في المكوّنات** (عربي أو إنجليزي).
  التنقّل بـ`Link` و`useRouter` من `@/i18n/navigation`؛ **ممنوع `next/link`**.
- **الجلسة تُشغَّل على نواة bcn-stage لا على وكيل:** تُفتح بـ`POST /api/v1/sessions` ثم يُشغَّل محتوى القاعدة من الشبكة
  (`createSession` من `@becan/player`) والمسرح (`@becan/stage`) يرسم الـOps على ساعة الصوت، وسؤال الفهم يُدار على الجهاز.
  التطبيق يقدّم الأزرار وساعة الصوت والمحمِّل ويحفظ ما تُصدره النواة: `PUT /me/progress/:course/:chapter` و`PUT /me/pace`.
  لا غرفة في الشرح نفسه: غرفة LiveKit (`ss_<sessionId>`) تُفتح حين يُظهر الطالب نيّة السؤال (تركيز صندوق الكتابة أو الإرسال، W4) ويأتي إليها المدرّس بعقد الغرفة في
  [architecture §6.3](https://github.com/Becan-Learning/becan-workspace/blob/dev/docs/architecture.md). العقد مع الخادم:
  [backend hand-off](https://github.com/Becan-Learning/becan-workspace/blob/dev/docs/specs/backend-hand-off.md).
- **bcn-stage يُستهلك من `vendor/` وحده** (لا مسار محلي ولا `pnpm link`). الترقية: `pnpm update-stage <الإصدار>` ثم `pnpm lint && pnpm type-check && pnpm test && pnpm build`.
- **محتوى القاعدة** من `CONTENT_CDN_URL` (بجانب `BACKEND_URL`): ملفات JSON عبر إعادة الكتابة `/cdn/*` في `next.config.ts` لأن المنطقة لا ترسل CORS لها، والصوت والصور مباشرةً. فصل منشور بلا `base/chapter.json` «قريبًا» ولا تُفتح له حصة.
- **Radix للآليات فقط** (حبس التركيز · Escape · البوابات) ويُلوَّن بالتوكنات. لا مظهر shadcn.
  نوافذ الجلسة داخل البوابة تعيد `data-theme="dark" data-surface="session"`.
- **أدوات الجلسة التي لا يدعمها النظام بعد لا تظهر في شريط الجلسة** — لا أزرار «قريبًا» ولا تزييف.
- **صوت الطالب لا يبلغ الوكيل إلا عبر «سؤال الطالب»** (زر «اسأل»): المايك مكتوم طوال الجلسة،
  ولا وضع مايك مفتوح — [ADR 0003](docs/adr/0003-student-voice-only-through-student-questions.md)
  و[العقد القديم](docs/agent-contract-student-question.md) (مرجعٌ تاريخي: حلّ محلّه عقد الغرفة في W6، [STATE](docs/STATE.md)).
- **الحساب من Better Auth في الخادم** والويب عميل فقط ([ADR 0004](docs/adr/0004-auth-lives-in-backend-behind-same-origin-proxy.md))؛ الكتالوج والتسجيل في المقررات من الخادم ([المواصفة](docs/specs/courses-enrollment.md))، والويب يحتفظ بقواعد العرض فقط.
- التحقق: `pnpm lint` ثم `pnpm type-check` ثم `pnpm build` ثم `pnpm check:static` (يفشل إن صارت صفحة ثابتة ديناميكية أو العكس).

## الهوية — مقفلة، لا تُقترح بدائل
كل الألوان من متغيرات CSS في `src/styles/tokens.css`.
**صفر قيمة لون صريحة (hex/rgb) في أي مكوّن.**
الخط: IBM Plex Sans Arabic — لا يُقترح خط آخر ولا اقتران خطوط.

### ثلاثة أدوار لا تتداخل أبدًا
- **المسرح** = الباذنجاني → خلفيات · أقسام كبيرة · أرضية التطبيق · رؤوس
- **الفعل** = الكهرماني → العناصر القابلة للضغط **فقط**. لا عناوين ولا أيقونات زينة
- **الدفء** = الجوزي → شعار · فواصل · رسوم. **لا يحمل نصًا أبدًا** (تباين 3.07:1)

`--live` الأخضر = «يحدث الآن» + إجابة صحيحة — **ممنوع كلون هوية**
`--error` النبيذي = خطأ فقط — **ممنوع للوقت أو الإلحاح**
`--aubergine-soft` ممنوع بجوار `--error` في نفس السياق

## الاتجاه — من لغة الواجهة
لغة الواجهة تضبط `lang` و`dir`: العربية RTL (أساسية، مسارات بلا بادئة)، والإنجليزية LTR تحت `/en`.
اتجاه أغلفة التخطيط من لغة الواجهة في المسار — **ممنوع تثبيت `dir="rtl"` أو `dir="ltr"` عليها**.

- خصائص منطقية فقط. في Tailwind: `ms-` `me-` `ps-` `pe-` `start-` `end-`
- **ممنوع** `ml-` `mr-` `pl-` `pr-` `left-` `right-` وأي `margin-left/right` في CSS
- رمز لاتيني داخل نص عربي يُلَفّ بـ `<span dir="ltr">` وإلا انقلب
- رمز عربي داخل نص إنجليزي يُلَفّ بـ `<span dir="rtl" lang="ar">`
- الأسهم والشيفرونات تنعكس مع الاتجاه · الساعة والميكروفون لا تنعكس
- **أرقام إنجليزية (0–9)** في كل الواجهة — لا أرقام هندية

لغات الواجهة · الشرح · المحتوى مستقلة — راجع [GLOSSARY.md](GLOSSARY.md)،
و[ADR 0001](docs/adr/0001-interface-and-explanation-language-are-separate.md)
و[ADR 0002](docs/adr/0002-arabic-unprefixed-no-browser-detection.md).

## Mobile-first
390px أولًا → 768 → 1120. أهداف اللمس ≥ 44×44px.
`:focus-visible` مرئي على كل عنصر تفاعلي. `prefers-reduced-motion` مطبَّق دائمًا.
ارتفاع السطر للنص العربي ≥ 1.7. عرض المتن ≤ 74 حرفًا.

## الشعور المستهدف
**«أنا ماسك الوضع»** — الانتقال من مبعثر ومتأخر إلى مسيطر وعارف بموقعه.
اختبار كل عنصر: *هل يزيد إحساسه بالسيطرة؟* إن لا — احذفه مهما كان جميلًا.

## أنماط بيكان العشرة — تُطبَّق على كل شاشة
1. **رقم واحد بارز** لكل شاشة — لا لوحة إحصائيات
2. **السبورة تُكتب تدريجيًا** متزامنة مع الصوت — لا سطر يظهر قبل نطقه
3. **مؤشر الصوت نبضة هادئة** (2–3ث للدورة) بالأخضر، ونصّه «يشرح الآن» لا «جارٍ التشغيل»
4. **بيانات حقيقية بدل ادّعاءات** — رمز المادة، الجامعة، عدد الفصول
5. **الطالب فاعل الجملة**: «أنجزت 3 فصول» لا «بيكان شرح لك»
6. **الملخص يذكر التعثّر** لا المدح — صفر إيموجي احتفالي
7. **الإلحاح كهرماني هادئ + فعل ممكن اليوم** — لا إنذار أحمر
8. **زر كهرماني أساسي واحد** لكل شاشة، والبقية روابط أو أزرار محدّدة الإطار
9. **الموقع فاتح · الجلسة داكنة** — الانتقال تلاشٍ 250ms لا وميض
10. على الجوال **كل تحكّم في الجلسة يسكن الثلث السفلي** (متناول الإبهام)

## قواعد على الأدوات
- **21st MCP:** للآليات فقط (قوائم منسدلة · بحث بالاقتراح · نوافذ · إمكانية وصول).
  لا تأخذ منها ألوانًا ولا تايبوغرافي ولا تخطيطًا. أعد تلوين أي مكوّن بـ tokens المشروع.
- **UI UX Pro Max:** تجاهل وحدات «لوحات الألوان» و«اقتران الخطوط» و«أنماط UI» — الهوية محسومة.
- **Motion:** للحركات المدفوعة بأحداث وقت التشغيل فقط. الثابتة تبقى CSS.

## ممنوع
- Lorem ipsum — استخدم النصوص العربية الحقيقية من `docs/design-brief.md`
- ذكر نطاق التغطية على اللاندينج، أو ادّعاء الشمول («كل موادك، كل جامعاتك»)
- عبارات تسويقية بلا معنى قابل للقياس
- إيموجي ✨ أو لغة «سحر الذكاء الاصطناعي»
- `<div onclick>` بدل `<button>`

## الاتجاه البصري
- **تايبوغرافي عريض جدًا للعناوين**: وزن 700، تتبّع سالب `-0.03em`. عنوان واحد يهيمن على الشاشة.
- **بطاقات كبيرة** (`--r-lg` / `--r-xl`) — رقم واحد لكل بطاقة + زر سهم دائري في الزاوية السفلية.
- فراغ سخي · حدود خفيفة · ظلال شبه معدومة في الوضع الفاتح.

### تدرّجات الأسطح — ثلاثة فقط
`--tint-aubergine` · `--tint-amber` · `--tint-walnut` — خلفيات بطاقات فقط.
**ممنوع اشتقاق تدرّج أخضر** — الأخضر حالة لا سطح.

### الخربشة
خط يدوي تحت كلمة واحدة في العنوان · SVG · اللون `--warmth` (#916140) · `stroke-width: 4`
(سُمك 4 يحقق قاعدة «الجوزي لا يُستخدم رفيعًا») · **مرة واحدة لكل شاشة كحد أقصى**.

### الـ3D — البيكانة فقط
الأصل الوحيد المسموح: **بيكانة مرندَرة بخامة جوزية دافئة وإضاءة استوديو ناعمة**.
ممنوع: فقاعات عامة · أشكال بلاستيكية لامعة · أي لون خارج اللوحة.
- **يعيش في:** Hero اللاندينج · فواصل أقسام الموقع · الحالات الفارغة · شاشات النجاح
- **يُمنع منعًا باتًا في:** شاشة الجلسة · صفحة المادة · الداشبورد اليومي
- **الأداء:** WebP/AVIF · مقاسات متعددة · `fetchpriority="high"` لصورة الـHero فقط · `loading="lazy"` لما دونها
- **للإطلاق:** بيكانة واحدة في الـHero تكفي. بقية العائلة بعد الإطلاق.

**القاعدة الحاكمة: الدفء في الخارج، التقشّف في الداخل.**
الموقع التسويقي غنيّ ودافئ. الجلسة داكنة صامتة خالية من أي زينة.

## Agent skills

### Branches & PRs

- **`main` is off-limits.** Only the repo owner touches it. Never check it out to work on, commit to it, push to it, rebase onto it, or merge into it.
- **Every piece of work starts on a new branch cut from the latest `dev`**: `git switch dev && git pull && git switch -c <branch>`.
- **PRs never target `main`.** The base is `dev` by default, or another branch when the situation calls for it (e.g. a stacked PR onto its parent branch). Always pass the base explicitly, since `gh` defaults to `main`: `gh pr create --base dev`.

### Issue tracker

Issues live in GitHub Issues on `Becan-Learning/bcn-web-client` (via `gh`). See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: one `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
