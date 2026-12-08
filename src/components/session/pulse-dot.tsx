/** نقطة الحالة بنبضتها: قرص بلونه، وحين `pulse` هالةٌ تنبض فوقه (2.6ث، `animate-speak`) وتسكن مع `prefers-reduced-motion`. الأخضر
    «يحدث الآن» (`live`، النمط ٣) وغيره حبر محايد. زينة: الحالة تُقال نصًّا بجانبها. مقاسها من `className` (العرض والارتفاع). */
export function PulseDot({ live, pulse, className }: { live: boolean; pulse: boolean; className: string }) {
  const skin = live ? "bg-live" : "bg-ink-2";
  return (
    <span aria-hidden="true" className={`relative flex shrink-0 items-center justify-center ${className}`}>
      {pulse ? <span className={`absolute inset-0 rounded-pill motion-safe:animate-speak ${skin}`} /> : null}
      <span className={`relative h-full w-full rounded-pill ${skin}`} />
    </span>
  );
}
