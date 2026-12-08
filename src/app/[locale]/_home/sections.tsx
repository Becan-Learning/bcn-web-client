import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import {
  ArrowForward,
  BadgeCheckIcon,
  LayersIcon,
  MicIcon,
  PlayIcon,
  SearchIcon,
  SmileChatIcon,
  SparkIcon,
  StarIcon,
  Waveform,
} from "@/components/becan/icons";
import { PrimaryButton, QuietLink, Section } from "@/components/becan/kit";
import { BecanMorph } from "@/components/becan/becan-morph";
import { getPlans } from "@/lib/plans/server";
import { PlanCard } from "@/app/[locale]/plans/plan-card";
import { FAQ } from "@/lib/data/faq";
import { FaqItem } from "@/app/[locale]/faq/faq-item";

/* أقسام اللاندينج — الشاشة ٤ في docs/design-brief.md.

   قاعدتان حاكمتان من البريف تسريان على كل ما دون:
   لا ذكر لنطاق التغطية، ولا ادّعاء شمول. */

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="font-display text-3xl leading-tight font-bold text-ink md:text-4xl xl:text-5xl">
      {children}
    </h2>
  );
}

/* ————— ثلاث جُمل تحت الـHero —————
   كل واحدة دعوى قصيرة وتحتها سببها. لا عناوين تسويقية بلا معنى
   قابل للقياس: «ما يخرف» دعوى، و«مدرَّب على مقررك» سببها.

   أسطح معتمة كما طُلبت، والكلمة أكبر عنصر فيها وأعلاه تباينًا:
   أبيض على الباذنجاني والزيتي الغامق. ووضوحها لم يكن يومًا من
   السطح بل من الختم الباهت الذي كان خلفها — حُذف، والقرص الفاتح
   يحمل الأيقونة فوقها لا تحتها. */

/* البطاقة تستجيب للمؤشّر: ترتفع بظلّ ويكبر قرص أيقونتها. حركة
   واحدة مقودة بفعل المستخدم لا دورة تعمل من نفسها.

   **مربّعان في الصفّ على الجوال** (2×2) لا عمودٌ واحد: العمود يجعل
   الثلاث شريطًا طويلًا يُمرَّر، والشبكة تُريها دفعةً واحدة.

   **والرابع فعل لا دعوى**: بطاقة كهرمانية تُكمل الشبكة وتقود إلى
   اختيار المقرر. وبها يكتمل المربّع — ثلاثُ دعاوى ومخرجٌ منها.

   ⚠️ وبها يعود الفعل الكهرماني إلى **أربعة مواضع** في اللاندينج
   (هيرو · هذه البطاقة · كيف يعمل · شريط الالتقاط)، وهو انحراف عن
   «زرّ كهرماني واحد لكل شاشة» مسجَّل في docs/STATE.md. أُضيف بطلب
   صريح — والفعل واحد ونصّه واحد في كل مواضعه.

   والمقاسات تصغر على الجوال: القرص 48px بدل 64، والكلمة 24px بدل 48 —
   وإلا خرجت البطاقة عن نصف عرض 390px. */

export async function ThreePoints({ cta }: { cta: string }) {
  const t = await getTranslations("Landing.Sections");
  const POINTS = [
    {
      claim: t("understandClaim"),
      why: t("understandWhy"),
      Icon: SmileChatIcon,
      fill: "bg-aubergine-base",
      edge: "border-aubergine-mid",
      mark: "bg-aubergine-tint text-aubergine-base",
      body: "text-aubergine-tint",
    },
    {
      claim: t("groundedClaim"),
      why: t("groundedWhy"),
      Icon: BadgeCheckIcon,
      fill: "bg-aubergine-deep",
      edge: "border-aubergine-mid",
      mark: "bg-tint-walnut text-warmth",
      body: "text-aubergine-tint",
    },
    {
      claim: t("easyClaim"),
      why: t("easyWhy"),
      Icon: SparkIcon,
      fill: "bg-olive-dark",
      edge: "border-olive",
      mark: "bg-olive-tint text-olive-deep",
      body: "text-olive-soft",
    },
  ];
  return (
    <Section className="pt-4 pb-16 md:pb-20">
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        {POINTS.map(({ claim, why, Icon, fill, mark, edge, body }) => (
          <li
            key={claim}
            className={`group flex flex-col items-center rounded-xl border p-5 text-center transition-transform duration-300 ease-out hover:-translate-y-2 hover:shadow-lift md:p-8 ${fill} ${edge}`}
          >
            {/* الأيقونة قرصًا فاتحًا على السطح المعتم لا ختمًا خلف
                النص: الختم الباهت كان يقع تحت الكلمة فيقلّل وضوحها،
                والكلمة هي المقصد. */}
            <span
              className={`flex h-12 w-12 items-center justify-center rounded-pill transition-transform duration-300 ease-out group-hover:scale-110 md:h-16 md:w-16 ${mark}`}
            >
              <Icon className="h-6 w-6 md:h-8 md:w-8" />
            </span>

            {/* الكلمة أكبر عنصر في البطاقة، أبيض على السطح المعتم
                وخلفها خالٍ تمامًا. */}
            <h2 className="mt-4 font-display text-2xl leading-tight font-bold tracking-tight text-on-dominant md:mt-6 md:text-4xl">
              {claim}
            </h2>
            <p className={`mt-2 leading-base md:mt-3 md:text-lg ${body}`}>
              {why}
            </p>
          </li>
        ))}

        {/* الرابع — الفعل */}
        <li>
          <Link
            href="/courses"
            className="group flex h-full flex-col items-center justify-center rounded-xl bg-pressable p-5 text-center text-on-pressable transition-transform duration-300 ease-out hover:-translate-y-2 hover:shadow-lift md:p-8"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-pill bg-on-pressable/15 transition-transform duration-300 ease-out group-hover:scale-110 md:h-16 md:w-16">
              {/* السهم يشير إلى نهاية السطر — يسارًا في RTL */}
              <ArrowForward className="h-6 w-6 md:h-8 md:w-8" />
            </span>

            <span className="mt-4 font-display text-2xl leading-tight font-bold tracking-tight md:mt-6 md:text-4xl">
              {cta}
            </span>
            <span className="mt-2 leading-base md:mt-3 md:text-lg">
              {t("freeNote")}</span>
          </Link>
        </li>
      </ul>
    </Section>
  );
}

/* ————— يسمع منك ويتكلم معك —————

   **سطر لا قسم**: بلا عنوان ولا وصف ولا بطاقات. الجملة نفسها هي
   المحتوى، والأيقونتان تقولان أي نصفٍ منها لمن — الميكروفون للطالب
   والموجة لبيكان. عنوانٌ فوقها كان يجعلها قسمًا ثالثًا بين قسمين،
   وهي ليست كذلك: هي فاصلةٌ تقول أهمّ ما يفرّق المنتج.

   **الحركة الوحيدة تناوبٌ في الإبراز**: النصف الفاعل بلونه كاملًا
   والآخر يخفت — فتُقرأ المناوبة حديثًا ذا اتجاهين بلا رسمٍ يشرحها.
   والنصّ نفسه لا يخفت أبدًا: الخفوت على الأيقونتين وحدهما فيبقى
   تباين الكلام كاملًا.

   الموجة خضراء `--live` كما هي في شريط الجلسة حرفيًا — «يحدث الآن».

   CSS لا Motion: حركة تعمل من نفسها بلا حدث (المزلق 12).
   و`prefers-reduced-motion` يثبّتها على أوّل مفتاح: الاثنتان
   ظاهرتان، فلا يضيع شيء. */

export async function TwoWayVoice() {
  const t = await getTranslations("Landing.Sections");
  return (
    <Section className="pb-16 md:pb-24">
      <div className="flex flex-col items-center justify-center gap-6 md:flex-row md:gap-12 xl:gap-16">
        {/* الشعار يصير وجهًا ويعود — أوّلًا في السطر، أي يمينه في RTL */}
        <BecanMorph className="shrink-0 text-ink" />

        {/* سطران لا سطر واحد: الجملة فعلان متقابلان، وسطرٌ واحد
            يجمعهما فيضيع تقابلهما. `block` على كل نصف يفرض القسمة
            في كل عرض بدل تركها لالتفاف النصّ. */}
        <p className="text-center font-display text-3xl leading-tight font-bold text-ink md:text-start md:text-4xl xl:text-5xl">
          {t.rich("voice", {
            hears: (chunks) => (
              <span className="flex items-center justify-center gap-3 md:justify-start">
                {/* الميكروفون لا ينعكس مع الاتجاه */}
                <MicIcon
                  aria-hidden="true"
                  className="animate-voice-hear h-[0.9em] w-[0.9em] shrink-0 text-aubergine-mid"
                />
                {chunks}
              </span>
            ),
            speaks: (chunks) => (
              <span className="mt-2 flex items-center justify-center gap-3 md:justify-start">
                {chunks}
                <Waveform
                  className="animate-voice-talk h-[0.62em] shrink-0 text-live"
                  bars={9}
                />
              </span>
            ),
          })}
        </p>
      </div>
    </Section>
  );
}

/* ————— كيف يعمل —————
   الترقيم مستحقّ هنا لا زخرفة: التسلسل نفسه هو المعلومة — لا تبدأ
   الشرح قبل اختيار الفصل. وسطر تحت كل خطوة يقول ماذا يحدث فيها. */

export async function HowItWorks({ cta }: { cta: string }) {
  const t = await getTranslations("Landing.Sections");
  const STEPS = [
    {
      step: t("chooseCourse"),
      detail: t("chooseCourseDetail"),
      Icon: SearchIcon,
    },
    {
      step: t("chooseChapter"),
      detail: t("chooseChapterDetail"),
      Icon: LayersIcon,
    },
    {
      step: t("start"),
      detail: t("startDetail"),
      Icon: PlayIcon,
    },
  ];
  return (
    <section id="how" className="relative overflow-hidden bg-aubergine-deep">
      {/* رسم خلفي — شبكة نقاط باهتة تعطي القسم عمقًا بلا أن تزاحم
          النص. تدرّج شعاعي يخفّها عند الحواف فلا تنتهي بخطّ حادّ. */}
      <span
        aria-hidden="true"
        className="dotgrid pointer-events-none absolute inset-0 opacity-[0.18]"
      />

      <div className="relative mx-auto w-full max-w-page px-4 py-16 md:px-8 md:py-20 xl:px-10">
        <h2 className="font-display text-3xl leading-tight font-bold text-on-dominant md:text-4xl xl:text-5xl">
          {t("howTitle")}</h2>

        <ol className="mt-10 grid gap-8 md:grid-cols-3 md:gap-6">
          {STEPS.map(({ step, detail, Icon }, i) => (
            <li key={step} className="relative flex gap-4 md:block">
              {/* الخيط الواصل بين الخطوات — يقول إنها سلسلة لا ثلاثة
                  عناصر متجاورة. يختفي بعد الأخيرة. */}
              {i < STEPS.length - 1 ? (
                <span
                  aria-hidden="true"
                  className="absolute start-6 top-14 bottom-[-2rem] w-px bg-aubergine-mid md:start-14 md:top-6 md:bottom-auto md:h-px md:w-[calc(100%-3.5rem)]"
                />
              ) : null}

              <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-pill bg-aubergine-base text-on-dominant">
                <Icon />
              </span>

              <div className="md:mt-5">
                <p className="text-sm font-semibold text-aubergine-soft">
                  {t("stepNumber", { step: String(i + 1) })}
                </p>
                <h3 className="mt-1 text-xl font-bold text-on-dominant">
                  {step}
                </h3>
                <p className="mt-1.5 leading-base text-aubergine-tint">
                  {detail}
                </p>
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-10">
          <PrimaryButton href="/courses" className="w-full sm:w-fit">
            {cta}
          </PrimaryButton>
        </div>
      </div>
    </section>
  );
}

/* ————— الدليل الاجتماعي —————

   عمودان: **الدعوى في بداية السطر، والشهادات تنساب في نهايته**.

   **الرقم هو العنوان وتتمّته**: لا سطر عنوانٍ ثالث فوقهما. `92%` ثم
   «من الطلاب قالوا…» جملة واحدة، وهي `h2` القسم كاملةً — فيقرؤها
   القارئ الصوتي جملةً لا رقمًا معلّقًا وعنوانًا منفصلًا. والرقم
   يكبر إلى حجم العرض لأنه صار العنوان لا رقمًا داخل فقرة.

   ————— الحركة —————

   ملفّ الاقتباسات يمنع **الشريط الدوّار** صراحةً: «الطالب لن ينتظر
   دورانه». وهذا اعتراضٌ على الاختفاء لا على الحركة — فالدوّار يُخفي
   بطاقتين ليعرض واحدة.

   والمنفَّذ هنا **انسياب لا دوران**: القائمة كلّها ظاهرة وتنزلق ببطء
   (32ث للدورة)، فلا بطاقة مخفيّة تنتظر دورها ولا شيء يُفوَّت. وتقف
   عند التمرير بالفأرة كي يُقرأ ما يُختار.

   **القائمة مكرّرة مرّتين** والإزاحة نصفُ ارتفاعها: العودة إلى الصفر
   تقع على صورة مطابقة فلا تُرى القفزة.

   **والفجوة داخل البطاقة (`mb`) لا بين القائمتين (`gap`)**: بالفجوة
   بينهما يصير الارتفاع `2H + G` ووحدةُ التكرار `H + G`، فلا يساويها
   النصف — وقيس الانزياح 8px في كل دورة. وبنقلها إلى البطاقة صارت كل
   قائمة وحدةً مكتفية بفجوتها الخلفية، والمجموع `2H` بالضبط.

   والنسخة الثانية `aria-hidden` وإلا قرأ القارئ الصوتي كل شهادة
   مرّتين.

   **التلاشي عند الحافّتين بقناع لا بتدرّج فوق البطاقات**: طبقةٌ فوقها
   كانت ستحجب ما تحتها عن الضغط، والقناع يخفت البكسل نفسه.

   وعلى الجوال يبقى الانسياب لكن بارتفاع أقصر — والعمودان يصيران
   طبقتين.

   المحتوى والمواصفات في `becan_testimonials.md`. */

const RATING = 4.12;

/** خمس نجوم، والتعبئة بالنسبة لا بالتقريب.
    والبطاقات بلا نجوم كما يشترط الملفّ: نجمةٌ فوق شهادةٍ تزاحم رقمها. */
async function Stars({ value }: { value: number }) {
  const t = await getTranslations("Landing.Sections");
  const pct = (value / 5) * 100;
  return (
    <span
      className="relative inline-flex"
      role="img"
      aria-label={t("ratingLabel", { rating: String(value) })}
    >
      <span aria-hidden="true" className="inline-flex gap-1 text-line">
        {Array.from({ length: 5 }).map((_, i) => (
          <StarIcon key={i} className="h-6 w-6" />
        ))}
      </span>

      {/* `start-0` لا `left-0`: القصّ يبدأ من بداية السطر في الاتجاهين */}
      <span
        aria-hidden="true"
        className="absolute inset-y-0 start-0 overflow-hidden text-warmth"
        style={{ inlineSize: `${pct}%` }}
      >
        <span className="inline-flex gap-1">
          {Array.from({ length: 5 }).map((_, i) => (
            <StarIcon key={i} className="h-6 w-6" />
          ))}
        </span>
      </span>
    </span>
  );
}

function VoiceCard({ voice }: { voice: { quote: string; fill: string; stats?: { value: string; label: string }[]; note?: string } }) {
  return (
    <li className={`mb-4 rounded-xl p-6 ${voice.fill}`}>
      {/* بلا علامة تنصيص زخرفية — الحاصرتان جزء من النصّ */}
      <blockquote className="text-lg leading-base font-medium text-ink">
        «{voice.quote}»
      </blockquote>

      <div className="mt-5 border-t border-ink/10 pt-4">
        {voice.stats ? (
          <dl className="flex flex-wrap gap-x-6 gap-y-3">
            {voice.stats.map((s) => (
              <div key={s.label}>
                <dd className="font-display text-2xl leading-none font-bold text-ink">
                  {s.value}
                </dd>
                <dt className="mt-1 text-xs text-ink-2">{s.label}</dt>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-ink-2">{voice.note}</p>
        )}
      </div>
    </li>
  );
}

/** التلاشي عند الحافّتين — قناعٌ على البكسل لا طبقةٌ فوق البطاقات. */
const FADE = {
  maskImage:
    "linear-gradient(to bottom, transparent, var(--ink) 9%, var(--ink) 91%, transparent)",
  WebkitMaskImage:
    "linear-gradient(to bottom, transparent, var(--ink) 9%, var(--ink) 91%, transparent)",
} as const;

export async function Proof() {
  const t = await getTranslations("Landing.Sections");
  const VOICES = [
    {
      quote:
        t("quoteOne"),
      stats: [
        { value: "28", label: t("sessions", { count: 28 }) },
        { value: "216", label: t("studyMinutes", { count: 216 }) },
        { value: "5.0", label: t("studentRating") },
      ],
      fill: "bg-tint-amber",
    },
    {
      quote: t("quoteTwo"),
      stats: [
        { value: "82", label: t("minutes", { count: 82 }) },
        { value: "21", label: t("sessionAverage", { count: 21 }) },
      ],
      fill: "bg-tint-aubergine",
    },
    {
      quote: t("quoteThree"),
      /* بلا بيانات سلوك: من استبيان مجهول، فمصدره هو دليله */
      note: t("surveySource"),
      fill: "bg-tint-walnut",
    },
  ];
  return (
    <Section className="py-16 md:py-20">
      <div className="grid items-center gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] md:gap-12 xl:gap-16">
        {/* ————— الدعوى ————— */}
        <div>
          <h2 className="font-display font-bold text-ink">
            <span className="block text-7xl leading-none text-warmth md:text-8xl xl:text-9xl">
              92%
            </span>
            <span className="mt-5 block max-w-measure text-2xl leading-snug md:text-3xl xl:text-4xl">
              {t("proofTitle")}{" "}
              <span aria-hidden="true" className="text-[0.8em]">🫡</span>
            </span>
          </h2>

          <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Stars value={RATING} />
            <p className="text-ink-2">
              {t.rich("rating", { rating: String(RATING), strong: (chunks) => <span className="font-semibold text-ink">{chunks}</span> })}
            </p>
          </div>

          <p className="mt-6 max-w-measure text-sm text-ink-2">
            {t("proofNote")}</p>
        </div>

        {/* ————— الشهادات تنساب ————— */}
        <div
          className="relative h-[26rem] overflow-hidden md:h-[32rem]"
          style={FADE}
        >
          <div className="animate-marquee marquee-track hover:[animation-play-state:paused]">
            <ul className="flex flex-col">
              {VOICES.map((v) => (
                <VoiceCard key={v.quote} voice={v} />
              ))}
            </ul>

            {/* النسخة الثانية تُكمل الدورة ولا تُقرأ */}
            <ul aria-hidden="true" className="flex flex-col">
              {VOICES.map((v) => (
                <VoiceCard key={v.quote} voice={v} />
              ))}
            </ul>
          </div>
        </div>
      </div>
    </Section>
  );
}

/* ————— اشترك الآن —————

   **العنوان فعلٌ لا تسمية**: «الأسعار» عنوان فهرس، و«اشترك الآن» طلب.
   وتحته المقارنة التي تبرّره.

   ⚠️ **«بسعر حصة واحدة» مرساةٌ يحذّر منها ملفّ البحث** (النتيجة 8:
   «مرساة سعر المدرس الخاص عندك مشكوك فيها»). كُتبت بطلب صريح، ويلزم
   تثبيت سعر الحصة قبل النشر وإلا صارت الجملة ادّعاءً غير مسنود.
   مسجَّلة في docs/STATE.md.

   **وجملة «بيكان نفسه في كل الخطط» حُذفت من هنا** بطلب صريح: العنوان
   طلبٌ لا مقارنة، وشرحُ التساوي في موضع الطلب يبرّد الاندفاع. وهي
   باقية في  حيث يقارن الطالب فعلًا.

   **المميّزة هي الوسطى** (لايت) لا الأخيرة: الوسط هو ما تقع عليه
   العين أولًا في شبكة ثلاثية، والقفزة من المجاني إليه أقصر — فهو
   أدعى للشراء من الأعلى سعرًا.

   وبطاقةُ الخطة مشتركة مع `/plans` (‏`./plans/plan-card`) فلا يفترق
   شكل التسعير بين موضعين. والباقة المدفوعة تقود إلى الدفع مباشرةً،
   والمقارنة الكاملة خلف رابط «قارن الباقات» تحت الشبكة. والمجانية
   تقود الزائر إلى `/join` والطالب إلى مقرراته، كما في `/plans`.

   **القسم ثابت (لا قراءة للكوكي هنا)**: يُرسم زرّ الباقة المجانية
   بنسخة الزائر، ويبدّله مكوّن عميل (`ViewerSwap`) بنسخة الطالب بعد
   التركيب. هذا هو كل ما يغيّره الطالب في اللاندينج؛ لا وسم «الحالية»
   هنا فلا حاجة إلى باقته. قراءة `getViewer()` هنا كانت تجعل الصفحة
   كلّها ديناميكية.

   **لا عدد فصول في البطاقة**، والدقائق وترجمتها إلى ساعات باقيتان —
   البريف يشترط الترجمة. والباقات من الخادم (`getPlans`): إن تعذّرت
   قراءتها يختفي القسم كلّه ولا تتأثر بقية الصفحة. */

export async function Pricing() {
  const [t, result] = await Promise.all([
    getTranslations("Landing.Sections"),
    getPlans(),
  ]);
  if (!result.ok) return null;
  return (
    <Section id="pricing" className="py-16 md:py-20">
      <SectionTitle>{t("pricingTitle")}</SectionTitle>

      <p className="mt-4 max-w-measure text-lg leading-base text-ink-2">
        {t.rich("pricingBody", { strong: (chunks) => <span className="font-semibold text-ink">{chunks}</span> })}
      </p>

      {/* `pt` يترك مجالًا لارتفاع البطاقة المميّزة فلا تُقصّ */}
      <ul className="mt-10 grid items-stretch gap-4 md:grid-cols-3 md:pt-3">
        {result.plans.map((plan) => (
          <li key={plan.id}>
            <PlanCard
              plan={plan}
              href={plan.price === 0 ? "/join" : `/checkout?plan=${plan.id}`}
              showBadge={plan.featured}
              freeAction="viewer"
            />
          </li>
        ))}
      </ul>

      <div className="mt-6">
        <QuietLink href="/plans">{t("comparePlans")}</QuietLink>
      </div>

      <p className="mt-4 text-sm text-ink-2">
        {t.rich("pricingNote", { refunds: (chunks) => <Link href="/refunds" className="font-semibold text-pressable underline underline-offset-4">{chunks}</Link> })}
      </p>
    </Section>
  );
}

/* ————— الأسئلة الشائعة على اللاندينج —————

   خمسة أسئلة من `src/lib/data/faq.ts` نفسه — **لا نسخة ثانية من
   النصّ**: تُنتقى بسؤالها فإن غُيّر في المصدر ظهر الخطأ في البناء لا
   في الصفحة.

   **أوّلها «وش الفرق بينك وبين ChatGPT؟»** كما يشترط البريف. وبهذا
   يعود أوّل اعتراضٍ على المنتج إلى اللاندينج بعد أن كان محذوفًا منها
   (انحراف مسجَّل في docs/STATE.md) — لكن جوابًا في مكانه لا قسمًا
   مستقلًّا يجادل.

   وموضعه **قبل شريط الالتقاط مباشرة**: الاعتراض يُرفع من الطريق في
   اللحظة التي تسبق الطلب، لا بعده. */

const LANDING_FAQ = [FAQ[0].questions[0], FAQ[1].questions[0], FAQ[0].questions[1], FAQ[3].questions[1], FAQ[3].questions[0]];

export async function LandingFaq() {
  const t = await getTranslations("Landing.Sections");
  return (
    <Section className="pb-16 md:pb-20">
      <SectionTitle>{t("faqTitle")}</SectionTitle>

      <div className="mt-8 max-w-measure overflow-hidden rounded-xl border border-line bg-surface">
        {LANDING_FAQ.map((item) => (
          <FaqItem key={item.q.ar} item={item} />
        ))}
      </div>

      <div className="mt-6">
        <QuietLink href="/faq">{t("faqLink")}</QuietLink>
      </div>
    </Section>
  );
}
