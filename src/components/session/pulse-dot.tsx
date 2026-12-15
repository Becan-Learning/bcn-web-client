/** The status dot with its pulse: a disc in its color, and when `pulse` is set a halo pulsing above it (2.6s, `animate-speak`) that stays still under `prefers-reduced-motion`. Green is
    «happening now» (`live`, pattern 3), and anything else is neutral ink. Decoration: the status is also said as text beside it. Its size comes from `className` (width and height). */
export function PulseDot({ live, pulse, className }: { live: boolean; pulse: boolean; className: string }) {
  const skin = live ? "bg-live" : "bg-ink-2";
  return (
    <span aria-hidden="true" className={`relative flex shrink-0 items-center justify-center ${className}`}>
      {pulse ? <span className={`absolute inset-0 rounded-pill motion-safe:animate-speak ${skin}`} /> : null}
      <span className={`relative h-full w-full rounded-pill ${skin}`} />
    </span>
  );
}
