/* ————— The logo becomes a face —————

   The two walnut-colored arcs inside the pecan shape are the very same features as the avatar's:
   both use `--warmth`, and both are crescents of one thickness. So the animation does not invent
   a relationship; it reveals one that already exists in the identity file.

   **The left arc rotates a quarter turn and becomes the mouth.** A vertical crescent that curves
   to the left; a quarter turn counterclockwise makes it curve downward — that is, a
   smile.

   **The right arc splits into two halves that become the eyes.** The halves are symmetric about
   the middle of the arc, so they settle at a tilt of ±10.66° from vertical — and the eyes spread
   apart symmetrically without our adjusting them by hand.

   **The cap does not fade — it is put on.** It is the only part of the logo that stays:
   it grows, drops and tilts slightly until it rests above the eyes. Through it the transformation reads
   as a person putting on a graduation cap, not as two shapes swapping. The shell and the middle
   line fade out and come back.

   **The coordinates are computed, not estimated.** The `0 0 120 120` box holds
   both: the logo paths are extracted from `Logo.ai` (see `logo.tsx`)
   and transformed into this box by a factor of 0.9438, and the face features use the coordinates of
   `BecanFace` (`viewBox 0 0 100 58`) moved into it with an offset of (10, 31).
   Any change to `BecanFace` must be recomputed here, or the two faces drift apart.

   **The animated paths are baked in with box coordinates**, not inside the transformed
   logo group: the CSS `transform` property **replaces** the SVG `transform`
   attribute rather than adding to it, so putting it on an element that carries the attribute
   erases its transform. Only the shell stays in the group, because it is not moved,
   it only fades.

   The animation is CSS, not Motion — a cycle that runs by itself with no event (docs/STATE.md, pitfall 14).
   And `prefers-reduced-motion` pins it to the last keyframe: the complete logo. */

/** The transform origin of each animated part — the chord of its arc or the center of its box, in box units. */
const ORIGIN = {
  mouth: "49.974px 66.894px",
  eyeA: "70.883px 55.979px",
  eyeB: "70.883px 77.81px",
  cap: "59.992px 17.009px",
} as const;

/* `non-scaling-stroke` is a requirement, not decoration: flipping the curvature axis during the swap passes
   through a scale of zero, and at that point the stroke vanishes if it follows the scale. With it the stroke
   stays round in cross-section whatever the scaling, and only its thickness is animated.

   The price is that the thickness is computed **in pixels**, not in box units — which is why the scene
   has a fixed size. See the conversion table next to the morph keyframes in `globals.css`. */
const STROKE = {
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round",
  vectorEffect: "non-scaling-stroke",
} as const;

/** The size is deliberately fixed at 160px and accepts no change from outside: every thickness in
    the morph keyframes is written in pixels (because `non-scaling-stroke` computes it that way),
    and any other size breaks its ratio to the box units. */
export function BecanMorph({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 120"
      width={160}
      height={160}
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {/* ————— The shell and the middle line: they fade out and come back ————— */}
      <g
        className="animate-morph-shell"
        transform="translate(34.5 10) scale(0.943841) translate(-183.125 357.414) scale(1 -1)"
        fill="none"
        stroke="currentColor"
        strokeWidth={5.033}
        vectorEffect="non-scaling-stroke"
      >
        <path d="M235.101 320.305 L235.101 276.375 C235.101 263.773,225.192 253.462,213.081 253.462 L207.195 253.462 C195.084 253.462,185.175 263.773,185.175 276.375 L185.175 320.305 C185.175 326.857,187.853 332.786,192.124 336.971 C197.83 342.561,207.163 339.618,209.067 331.708 C209.76 328.827,210.141 325.68,210.141 322.384 C210.141 325.678,210.522 328.823,211.214 331.701 C213.115 339.613,222.453 342.558,228.157 336.966 C232.426 332.781,235.101 326.854,235.101 320.305 Z" />
        <path d="M210.138 315.827 L210.138 253.462" strokeLinecap="round" />
      </g>

      {/* ————— The features: walnut-colored in both states ————— */}
      <g className="text-warmth">
        {/* The left arc → the mouth */}
        <path
          {...STROKE}
          className="animate-morph-mouth"
          style={{ transformBox: "view-box", transformOrigin: ORIGIN.mouth }}
          d="M49.974 45.063 C49.974 45.063,40.66 69.337,49.974 88.726"
        />

        {/* The right arc — two adjoining halves that read as one arc.

            The blink is folded into the keyframes of each half, not applied to a group wrapping them:
            two animations on one element are impossible (both are `transform`). */}
        <path
          {...STROKE}
          className="animate-morph-eye-a"
          style={{ transformBox: "view-box", transformOrigin: ORIGIN.eyeA }}
          d="M68.828 45.063 C68.828 45.063,72.570 54.815,72.938 66.894"
        />
        <path
          {...STROKE}
          className="animate-morph-eye-b"
          style={{ transformBox: "view-box", transformOrigin: ORIGIN.eyeB }}
          d="M72.938 66.894 C73.151 73.872,72.238 81.626,68.828 88.726"
        />
      </g>

      {/* ————— The cap: it is put on, and drawn above everything ————— */}
      <g
        className="animate-morph-cap"
        style={{ transformBox: "view-box", transformOrigin: ORIGIN.cap }}
        fill="none"
        stroke="currentColor"
        strokeLinejoin="round"
      >
        <path
          d="M58.877 19.858 L36.296 16.262 C35.916 16.201,35.932 15.994,36.323 15.916 L58.556 11.448 C58.684 11.421,58.83 11.416,58.96 11.432 L83.674 14.485 C84.083 14.535,84.091 14.751,83.688 14.834 L59.321 19.847 C59.18 19.876,59.015 19.88,58.877 19.858 Z"
          fill="currentColor"
          strokeWidth={2.832}
        />
        <path
          d="M80.51 15.099 C80.51 15.099,81.622 19.16,80.51 21.558"
          strokeWidth={1.888}
          strokeLinecap="round"
        />
        <path
          d="M80.51 21.558 L81.09 22.602 L79.931 22.602 Z"
          fill="currentColor"
          strokeWidth={1.888}
        />
      </g>
    </svg>
  );
}
