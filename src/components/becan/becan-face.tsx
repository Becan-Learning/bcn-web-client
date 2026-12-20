"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { motion, useReducedMotion, useSpring } from "motion/react";

/* The Becan face.

   The cap is currently removed — the Cap component is still exported from this file,
   so it comes back with one line. Its source is the identity file (SVG/Asset 1.svg).

   The eyes and the smile are drawn here because they move: it blinks both eyes
   together, then winks with one, and tilts its head slightly. */

const EYE = {
  transformBox: "fill-box" as const,
  transformOrigin: "center" as const,
};

export function Cap() {
  return (
    <g
      transform="translate(1.5 2) scale(2.16)"
      fill="none"
      stroke="currentColor"
      strokeMiterlimit={10}
    >
      {/* Tassel tip */}
      <polygon
        points="39.27 12.28 39.58 12.83 39.89 13.38 39.27 13.38 38.66 13.38 38.97 12.83 39.27 12.28"
        strokeLinecap="round"
        strokeWidth={2}
      />
      {/* Cap body */}
      <path
        d="m21.48,10.44L1.74,6.46c-.33-.07-.32-.29.02-.37L21.13,1.52c.11-.03.24-.03.35-.01l21.59,3.42c.36.06.37.29.01.37l-21.23,5.13c-.12.03-.27.03-.39,0Z"
        fill="currentColor"
        strokeWidth={3}
      />
      {/* Tassel cord — fill=none set explicitly: the source leaves it unset, so it fills black */}
      <path
        d="m39.27,5.43s1.18,4.3,0,6.84"
        strokeLinecap="round"
        strokeWidth={2}
      />
    </g>
  );
}

/* The Becan face, miniaturized — for small sizes such as the play button.

   It is not BecanFace at a smaller size: that one runs two springs, two blink cycles and a tilt,
   all of which are lost below 24px while their cost remains. Here there are just two eyes and a mouth.

   It inherits its color through currentColor, so it works on amber and on anything else, and the mouth
   moves with CSS rather than Motion because its movement is a fixed cycle, not driven by an event. */
export function BecanGlyph({
  /* Matches the cropped viewBox ratio (68×52 ≈ 1.31:1). A square box
     squeezes the face into its middle so it shrinks — and the wrong ratio was the first reason
     it looked different from the large face. */
  className = "h-5 w-[26px]",
  speaking = false,
}: {
  className?: string;
  speaking?: boolean;
}) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      /* The shapes are copied verbatim from BecanFace below — the same eye
         coordinates and the same smile arc and thickness. Any change to the
         large face must be carried over here, or the two faces drift apart.

         Only the viewBox is cropped to the face's bounds (16 6 68 52) instead of
         100×58: the original leaves a wide margin around the features, and at 28px
         the eye becomes 3.4×5.2 pixels, reads as a dot, and the face turns into a
         generic smiley. Cropping enlarges the features without changing their shape. */
      viewBox="16 6 68 52"
      className={`${speaking ? "" : "animate-face-tilt"} ${className}`}
      style={{ transformBox: "fill-box", transformOrigin: "center bottom" }}
      fill="currentColor"
    >
      {/* The eyes always blink, and the wink happens only before the start: during the explanation
          the mouth is enough, and a wink while speaking distracts from what is being said. */}
      <rect
        x="30"
        y="10"
        width="12"
        height="19"
        rx="6"
        className="animate-blink"
        style={EYE}
      />
      <rect
        x="58"
        y="10"
        width="12"
        height="19"
        rx="6"
        className={speaking ? "animate-blink" : "animate-wink"}
        style={EYE}
      />

      {/* The mouth is the smile arc itself — while speaking it stretches and recoils
          at an irregular rhythm so it reads as speech, and it is not swapped for another shape so that
          the face does not change between its two states. */}
      <path
        d="M24 42c16 11 36 11 52 0"
        stroke="currentColor"
        strokeWidth="11"
        strokeLinecap="round"
        fill="none"
        className={speaking ? "animate-talk" : undefined}
        style={
          speaking
            ? { transformBox: "fill-box", transformOrigin: "center" }
            : undefined
        }
      />
    </svg>
  );
}

/** A point the face looks at, in screen coordinates. null = looks straight ahead. */
export type LookPoint = { x: number; y: number } | null;

export function BecanFace({
  className = "w-24",
  lookAt = null,
  capped = false,
}: {
  className?: string;
  lookAt?: LookPoint;
  /** Puts the graduation cap on the face (the payment result's celebration only). */
  capped?: boolean;
}) {
  const t = useTranslations("Brand");
  const reduce = useReducedMotion();
  const svgRef = useRef<SVGSVGElement>(null);

  /* Offset of the eyes toward the point, via a spring so they follow smoothly rather than in jumps */
  const dx = useSpring(0, { stiffness: 220, damping: 20, mass: 0.4 });
  const dy = useSpring(0, { stiffness: 220, damping: 20, mass: 0.4 });

  useEffect(() => {
    if (!lookAt || reduce) {
      dx.set(0);
      dy.set(0);
      return;
    }
    const box = svgRef.current?.getBoundingClientRect();
    if (!box) return;
    // The center of the eye line, not the center of the frame
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height * 0.34;
    const vx = lookAt.x - cx;
    const vy = lookAt.y - cy;
    const len = Math.hypot(vx, vy) || 1;
    dx.set((vx / len) * 5);
    dy.set((vy / len) * 3.5);
  }, [lookAt, reduce, dx, dy]);

  /* 5.2 s cycle: a blink with both eyes at the start, then a wink with the right eye in the middle. */
  const blink = reduce
    ? undefined
    : {
        scaleY: [1, 0.08, 1, 1, 1],
        transition: {
          duration: 5.2,
          times: [0, 0.03, 0.06, 0.6, 1],
          repeat: Infinity,
          ease: "easeInOut" as const,
        },
      };

  const wink = reduce
    ? undefined
    : {
        scaleY: [1, 0.08, 1, 1, 0.08, 1, 1],
        transition: {
          duration: 5.2,
          times: [0, 0.03, 0.06, 0.5, 0.53, 0.57, 1],
          repeat: Infinity,
          ease: "easeInOut" as const,
        },
      };

  const tilt = reduce
    ? undefined
    : {
        rotate: [0, -3, 0, 2, 0],
        transition: {
          duration: 7.5,
          repeat: Infinity,
          ease: "easeInOut" as const,
        },
      };

  return (
    <motion.svg
      ref={svgRef}
      role="img"
      aria-label={t("name")}
      viewBox={capped ? "0 0 100 82" : "0 0 100 58"}
      className={className}
      animate={tilt}
      style={{ transformBox: "fill-box", transformOrigin: "center bottom" }}
    >
      {/* The cap's own frame is 100 wide and about 30 tall, so the face moves down to make room under it. */}
      {capped ? (
        <g className="text-warmth">
          <Cap />
        </g>
      ) : null}
      <g className="text-warmth" transform={capped ? "translate(0 24)" : undefined}>
        <motion.g style={{ x: dx, y: dy }}>
          <motion.rect
            x="30"
            y="10"
            width="12"
            height="19"
            rx="6"
            fill="currentColor"
            style={EYE}
            animate={blink}
          />
          <motion.rect
            x="58"
            y="10"
            width="12"
            height="19"
            rx="6"
            fill="currentColor"
            style={EYE}
            animate={wink}
          />
        </motion.g>
        <path
          d="M24 42c16 11 36 11 52 0"
          stroke="currentColor"
          strokeWidth="11"
          strokeLinecap="round"
          fill="none"
        />
      </g>
    </motion.svg>
  );
}
