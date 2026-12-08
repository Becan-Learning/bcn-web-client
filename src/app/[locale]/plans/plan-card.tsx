import { useLocale, useTranslations } from "next-intl";
import { localize } from "@/i18n/localized";
import { Link } from "@/i18n/navigation";
import { PrimaryButton } from "@/components/becan/kit";
import { ViewerSwap } from "@/components/becan/viewer-swap";
import { coursesLabel, hoursLabel, sessionsLabel } from "@/lib/plans/labels";
import { formatPrice, type PlanView } from "@/lib/plans/view";

/* بطاقة الخطة — مشتركة بين قسم الأسعار في اللاندينج وصفحة `/plans`،
   فلا يفترق شكل التسعير بين موضعين.

   **المميّزة سطحٌ باذنجانيّ معتم لا تعبئة خفيفة**: الحدّ الملوّن
   والتعبئة الفاتحة تُقرآن «مختلفة قليلًا»، والسطح المعتم يُقرأ
   «هذه هي». وترتفع درجةً على الديسكتوب بظلٍّ وإزاحة، فتُقرأ مرفوعة
   لا مجاورة.

   و`data-theme="dark"` عليها يقلب التوكنات إلى نسخها الداكنة — فالنصّ
   يصير فاتحًا والكهرماني يصير `--amber-bright` فيقرأ زرّها على
   الباذنجاني العميق بدل أن يذوب فيه. وهو نمط `CaptureBand` نفسه.

   **و`text-ink` مثبَّت على الغلاف**: النصّ داخل سمة الثيم يرث لون
   `body` لا لون السطح — مزلق مسجَّل في docs/STATE.md.

   **الرقم البارز عدد الدقائق**، وتحته ترجمتها إلى ساعات — الطالب لا
   يقيس مذاكرته بالدقيقة، والبريف يشترط الترجمة. ولا تقدير لعدد الفصول
   في أي موضع: الدقائق لا تُترجَم إلى فصول.

   **السعر لدورة الاستخدام (30 يومًا) لا «شهر»**، والأرقام من الخادم. */

/** وجهة المدفوعة وزرّا المجانية — مكانها الوحيد هنا، فلا يعيد كل مستدعٍ تقريرها */
const CHECKOUT = (planId: string) => `/checkout?plan=${planId}`;
const FREE_FOR_GUEST = "/join";
const FREE_FOR_STUDENT = "/home";

export function PlanCard({
  plan,
  /** الوسم يظهر على المميّزة وحدها في اللاندينج، وعلى الكلّ في `/plans` */
  showBadge = true,
  /** باقة الطالب الحالية — لا تُوسم إلا حين يُعرف أنها باقته */
  current = false,
  /** من يُرسم له زرّ الباقة المجانية: الزائر يبدأ (`/join`)، والطالب يرجع
      إلى مقرراته (`/home`)، والمدفوعة تذهب إلى الدفع في الحالين.
      `"guest"`/`"student"` لصفحة تعرف قارئها (`/plans`)؛ و`"client"`
      للصفحات الثابتة: يُرسم زرّ الزائر في HTML ويبدّله عميلٌ بزرّ الطالب
      بعد التركيب (`ViewerSwap`)، فلا تقرأ الصفحة ترويسات الطلب. */
  viewer = "guest",
}: {
  plan: PlanView;
  showBadge?: boolean;
  current?: boolean;
  viewer?: "guest" | "student" | "client";
}) {
  const t = useTranslations("PlanCard");
  const facts = useTranslations("PlanFacts");
  const locale = useLocale();
  const name = localize(plan.name, locale);
  const featured = plan.featured;
  const free = plan.price === 0;
  const hours = hoursLabel(facts, plan);
  const actionButton = (to: string, label: string) =>
    featured ? (
      <PrimaryButton href={to} className="w-full">
        {label}
      </PrimaryButton>
    ) : (
      <Link
        href={to}
        className="inline-flex h-14 w-full items-center justify-center rounded-pill border border-aubergine-mid px-6 font-semibold text-aubergine-base"
      >
        {label}
      </Link>
    );
  const guestButton = () => actionButton(FREE_FOR_GUEST, t("startFree"));
  const studentButton = () => actionButton(FREE_FOR_STUDENT, t("goHome"));

  return (
    <div
      {...(featured ? { "data-theme": "dark" as const } : {})}
      className={`flex h-full flex-col rounded-xl p-6 md:p-8 ${featured
        ? "bg-aubergine-deep text-ink shadow-lift md:-translate-y-3"
        : "border border-line bg-surface text-ink"
        }`}
    >
      {/* الاسم والوسم — الوسم يحجز سطره دائمًا فلا تتفاوت البطاقات */}
      <div className="flex min-h-8 items-start justify-between gap-2">
        <h3 className="text-lg font-bold text-ink">{name}</h3>

        {current ? (
          <span className="shrink-0 rounded-pill border border-line px-3 py-1 text-xs font-semibold text-ink-2">
            {t("current")}</span>
        ) : showBadge && plan.badge ? (
          <span
            className={`shrink-0 rounded-pill px-3 py-1 text-xs font-semibold ${featured
              ? "bg-pressable text-on-pressable"
              : "border border-aubergine-mid text-aubergine-base"
              }`}
          >
            {localize(plan.badge, locale)}
          </span>
        ) : null}
      </div>

      {/* السعر */}
      <p className="mt-5 flex items-baseline gap-2">
        {free ? <span className="font-display text-6xl leading-none font-bold text-ink">{formatPrice(plan.price)}</span> : t.rich("price", {
          priceLabel: formatPrice(plan.price),
          price: (chunks) => <span className="font-display text-6xl leading-none font-bold text-ink">{chunks}</span>,
          unit: (chunks) => <span className="text-ink-2">{chunks}</span>,
        })}
      </p>
      <p className="mt-2 text-sm text-ink-2">
        {free ? t("freeNote") : t("vatIncluded")}
      </p>

      {/* الدقائق وترجمتها والمقررات والحصص — لا عدد فصول */}
      <div
        className={`mt-7 border-t pt-6 ${featured ? "border-aubergine-mid" : "border-line"
          }`}
      >
        <p className="font-display text-3xl leading-none font-bold text-ink">
          {plan.minutes === null
            ? t.rich("minutesUnlimited", {
              amount: (chunks) => <>{chunks}</>,
              unit: (chunks) => <span className="ms-2 text-base font-normal text-ink-2">{chunks}</span>,
            })
            : t.rich("minutes", {
              count: plan.minutes, countLabel: String(plan.minutes),
              amount: (chunks) => <>{chunks}</>,
              unit: (chunks) => <span className="ms-2 text-base font-normal text-ink-2">{chunks}</span>,
            })}
        </p>
        {/* ترجمة الدقيقة إلى ساعات — الطالب لا يقيس مذاكرته بالدقيقة */}
        {hours ? <p className="mt-2 text-sm text-ink-2">{hours}</p> : null}
        <p className="mt-4 font-semibold text-ink">{coursesLabel(facts, plan)}</p>
        <p className="mt-1 text-sm text-ink-2">{t("sessionsPerPeriod", { sessions: sessionsLabel(facts, plan) })}</p>
      </div>

      {/* الفعل — كهرماني على المميّزة وحدها */}
      <div className="mt-8 flex flex-1 items-end">
        {current ? (
          <span className="inline-flex h-14 w-full cursor-default items-center justify-center rounded-pill border border-line px-6 font-semibold text-ink-2">
            {t("current")}</span>
        ) : !free ? (
          actionButton(CHECKOUT(plan.id), t("choose", { plan: name }))
        ) : viewer === "client" ? (
          <ViewerSwap guest={guestButton()} student={studentButton()} />
        ) : viewer === "student" ? (
          studentButton()
        ) : (
          guestButton()
        )}
      </div>
    </div>
  );
}
