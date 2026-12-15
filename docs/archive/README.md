# Archive of the old `docs/STATE.md`

`STATE-until-2026-12-09.md` is the project state document as it stood on 2026-12-09 (about 300 KB, in Arabic), moved here unedited and untranslated.
It holds the dated change notes, the measurements and the history behind decisions; some of it describes code that no longer exists (the old board, `ui-control`, `RESUME_BLOCK`, the `app/_ui/` paths).
The current state is [`../STATE.md`](../STATE.md) (under 25 KB, in English). Nothing was deleted: what the current file does not carry is here.

Every section of the old document and where it went ("§" is a section of the current file; line numbers are lines of the archive file):

| Line | Old section | Where it went |
|---|---|---|
| 1 | حالة المشروع — تسليم لجلسة جديدة | Replaced by the title and intro of the current file. |
| 8 | إتاحة الفصل: ما يلعبه الطالب يقرّره الخادم · 2026-12-09 | §1 (availability), §2 (open path). Rest: archive. |
| 25 | robots.txt و sitemap.xml · 2026-12-09 | §5 (SEO), pitfall 5. Rest: archive. |
| 38 | شاشة الحصة: ثلاثة إصلاحات صغيرة · 2026-12-09 | §2, pitfalls 24 and 25, §3 (the skeleton copies `TopBar`). Measurements: archive. |
| 63 | الرسائل تصل المتصفّح بالمقطع لا كلُّها · 2026-12-08 | §4 (messages per segment). Measurements and the scanner's full list of forms: archive. |
| 100 | شاشة الجلسة: ترتيب الشيفرة للوضوح والاختبار · 2026-12-08 | §2 (core, screen, slides, CSS arrangement), pitfalls 15 to 20. Profiling and screenshot evidence: archive. |
| 116 | إقلاع الجلسة وصمودها · 2026-12-08 | §2 (open path, timeouts, tour, recovery), pitfall 11, 12. Measurements: archive. |
| 133 | انقطاع الخادم لا يُقرأ «غير موجود» وهياكل التحميل · 2026-12-08 | §3 (outages and loading), pitfalls 7 and 8. The audit table: archive. |
| 208 | اشرح السلايد (#103) · 2026-12-03 | §2 (slides: "Explain slide"). Rest: archive. |
| 220 | شاشة الجلسة: ثلاثة ترتيبات وشجرة واحدة · 2026-12-08 | §2 (arrangements, bar, index, slides, stage), §7 deviations 6 to 8, pitfalls 15 to 20. |
| 242 | المسرح يملأ مساحته (W10) · 2026-12-02 | §2 (stage frame), pitfall 18. Rest: archive. |
| 250 | شريط الجلسة: «اسأل» واحد وإنهاء الحصة في الشريط العلوي · 2026-12-02 | §2 (the "Ask" button, top-bar exit), §7 deviation 6. Rest: archive. |
| 266 | السلايدات ولوح المحادثة والفهرس: السلوك · 2026-12-02 | §2 (index, chat panel, slides). Rest: archive. |
| 279 | سقف الإجابات الحيّة (W8) · 2026-12-02 | §2 (Ask: the cap). Rest: archive. |
| 288 | أوامر الباب الأمامي (W7) · 2026-12-02 | §2 (Ask: front-door commands, end confirmation). Rest: archive. |
| 302 | جولة أول حصة (W9) · 2026-12-02 | §2 (first-Session tour). Rest: archive. |
| 312 | اسأل بصوتك (W6) · 2026-12-02 | §2 (Ask: microphone). Rest: archive. |
| 324 | الإجابة الحيّة تُرسم (W5) · 2026-12-02 | §2 (Ask: live answers, ordered delivery). Rest: archive. |
| 333 | اسأل بالكتابة وأسمع الإجابة (W4) · 2026-12-02 | §2 (Ask). The old arrangement text: archive. |
| 349 | التنقّل في الفصل والوتيرة (W2) · 2026-12-02 | §2 (index, Pace, jumps). Rest: archive. |
| 366 | شاشة الجلسة على bcn-stage (W1) · 2026-12-02 | §2 (open path, time and progress). The deleted old screen: archive only (history). |
| 403 | الدخول بخطوتين للمشرف · 2026-10-27 | §1 (sign-in: the admin's second step). Rest: archive. |
| 417 | المشرف يفتح الفصل غير المنشور · 2026-10-25 | §1 (allowance: an unlimited account starts any Chapter). Rest: archive. |
| 428 | التراجع عن المرحلة 2 · 2026-10-25 | Archive only (history: phase 2 reverted). |
| 445 | السلايدات: التتبّع والاختيار · 2026-10-20 | §2 (slides). Rest: archive. |
| 455 | تقييم الحصة ببطاقة في صفحة المقرر · 2026-10-20 | Archive only (history: the rating card was removed with the old session screen; §9 says to bring it back only on the owner's word). |
| 474 | الدخول والتسجيل بـGoogle · 2026-10-20 | §1 (sign-in: Google). Rest: archive. |
| 504 | نطاق الإطلاق الأولي — مكتمل · 2026-10-13 | §1 (allowance). The operational list (webhooks, agent deploy, Langfuse prompts) is history: archive only. |
| 549 | نموذجا التواصل واطلب مقررًا يرسلان إلى Google Forms · 2026-10-13 | §1 (forms). Rest: archive. |
| 575 | نموذج «اطلب مقررًا» (`/request`) | §1 (forms). Rest: archive. |
| 602 | بلوغ حدود الاستخدام في نهاية الحصة وملخّصها · 2026-10-13 | Archive only (history: the end-of-Session limit block of the old screen). |
| 627 | بدء الحصة مشروط بحدود الاستخدام · 2026-10-13 | Archive only (history). |
| 652 | حدود الاستخدام وحدّ المقررات · 2026-10-13 | §1 (allowance) and `src/components/becan/quota.tsx`. Rest: archive. |
| 674 | الباقة — بيانات حقيقية من الخادم · 2026-10-13 | §1 (allowance). Rest: archive. |
| 691 | الصياغة العربية — الحصة · الباقة · 2026-10-13 | Archive only (wording: the glossary and `messages/` hold it). |
| 699 | الأسعار والدفع التجريبي · 2026-10-26 | §1 (payment is a mock), §9 (a real gateway). Rest: archive. |
| 776 | الكتالوج والتسجيل في المقررات — 2026-10-12 | §1 (data). Rest: archive. |
| 807 | الحساب — Better Auth من الخادم · 2026-10-11 | §1 (sign-in), ADR 0004. Rest: archive. |
| 841 | سؤال الفهم — الوكيل يفتحه ويغلقه · 2026-10-06 | Archive only (the `set_checkpoint` contract of the old agent; the client no longer uses it). |
| 853 | سؤال الطالب — صوت بإذن ضغطة · 2026-10-05 | Archive only (the old student-question contract, replaced by the room contract: §2, Ask). |
| 878 | السبورة — العقد الثالث (board v3) · 2026-10-04 | Archive only (board v3 and `ui-control`: the client no longer uses them). |
| 904 | لغة الواجهة — البنية الأساسية · 2026-10-02 | Pitfall 2 (language choice), `CLAUDE.md` (Direction), ADRs 0001 and 0002. Rest: archive. |
| 972 | الدمج — becan-design + old-sanad · 2026-09-14 | Archive only (the merge of two reference projects; its "still temporary" lists are stale). |
| 985 | الجلسة صارت حقيقية — `src/components/session/` | Archive only. |
| 1011 | ما زال مؤقّتًا | Archive only. |
| 1018 | مراجعة design-reviewer بعد الدمج — ما تُرك عمدًا | Archive only. |
| 1028 | أين وصلنا | §1 (the routes table), §7 deviations 11 and 12. The rest (the old session layout, the chalkboard lamp, the play-button face, the Session grey ladder) is history: archive only; the colours are in `tokens.css`. |
| 1242 | الشعار والهيدر — 2026-08-23 | Archive only (the logo and header, 2026-08-23). |
| 1290 | مفردة المنتج: «مقرر» لا «مادة» — 2026-08-24 | Archive only (wording). |
| 1319 | الأسعار والدليل الاجتماعي والدعم — 2026-08-24 | §9 (the testimonials). Rest: archive. |
| 1321 | الأسعار: مصدر واحد، والفارق كمّيّ لا وظيفيّ | Archive only. |
| 1336 | الدليل الاجتماعي — `becan_testimonials.md` | §9 (testimonials: copy word for word before publishing). Rest: archive. |
| 1377 | الأسئلة الشائعة على اللاندينج | Archive only. |
| 1389 | زرّ الدعم الطافي — `app/_ui/support-button.tsx` | Archive only (`WHATSAPP` is in `src/lib/data/support.ts`). |
| 1408 | سطر «يسمع منك ويتكلم معك» — اللاندينج، 2026-08-23 | Archive only. |
| 1437 | الشعار يصير وجهًا — `BecanMorph`، 2026-08-23 | Archive only (`BecanMorph` is in `src/components/becan/becan-morph.tsx`; its CSS comment says why it is not Motion). |
| 1483 | الخطّان يتبادلان موضعيهما | Archive only. |
| 1511 | السُّمك: `non-scaling-stroke` ومقاسٌ ثابت | Archive only. |
| 1547 | الوقفة: يرمش ويغمز | Archive only. |
| 1563 | الإيقاع — ضُبط بملاحظات متتابعة من المستخدم | Archive only. |
| 1592 | إيموجي الكلمات المتعاقبة — انحراف معتمَد 2026-08-23 | §7 deviation 10. Rest: archive. |
| 1608 | دفعة الدفع والإعدادات والسياسات والدعم — قرارات 2026-08-23 | §9 (before launch). Rest: archive. |
| 1666 | ⚠️ ما يحتاج تثبيتًا قبل الإطلاق — لا يُنشَر كما هو | §9 (before launch). Rest: archive. |
| 1691 | نظام التصميم | §6 (design system). The old `app/_ui/` paths are stale: the map is in `CLAUDE.md`. |
| 1693 | التوكنات — `styles/tokens.css` | §6. |
| 1704 | المكوّنات المشتركة — `app/_ui/` | §6 (the file table was stale: `app/_ui/` is `src/components/becan/`). |
| 1725 | الخطوط | §6. |
| 1733 | انحرافات متعمَّدة عن الهوية والبريف | §7 (old 1, 3, 4, 5, 6, 9, 10, 11, 12 are now 1 to 9; old 2 (a waveform in the Session), 7 and 8 (the confirmation screen, the course page's progress panel) are about screens that no longer exist and are dropped). Full table: archive. |
| 1754 | مزالق تقنية اكتُشفت بالتجربة | §8 (pitfalls). Old numbers 1 to 27 are renumbered; pitfalls about files that no longer exist, the old board and fixes already applied are archive only. |
| 1918 | البيانات | Archive only (stale: `app/courses/catalog.ts`, `script.ts` and the nine-course demo data do not exist). |
| 1933 | مفتوح ويحتاج قرارًا | §9. The items about `RESUME_BLOCK`, `/courses-states` and the old `design-reviewer` list are stale and stay in the archive. |
| 1972 | التشغيل والتحقّق | §10. Rest: archive. |
| 1995 | الخطوة التالية | Archive only (stale: `RESUME_BLOCK`, `resumePoint()`, `/courses-states`). |
