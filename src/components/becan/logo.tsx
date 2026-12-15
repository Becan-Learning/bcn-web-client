import { useTranslations } from "next-intl";
import Image from "next/image";

/* ————— The Becan logo —————

   **The logo as it is, from the identity file itself** — no re-composition and no near
   copy: `New Becan Identity/Logo/Logo.png` in both its versions, cropped only of
   its excess white (`ink box` = 753×444 out of 770×612, so the ratio
   1.696 is the logo's real ratio, not the file's).

   **Two official versions, no derived tinting:**
   - `becan-logo.png` — for light surfaces.
   - `becan-logo-light.png` — the white version (`LOGO W`) for dark
     surfaces: the footer and the capture bar. It is also an identity file, so we
     do not invent a version by applying a color filter.

   `next/image` serves them as WebP/AVIF at the requested size, and the original is 753px wide
   — seven times what shows in the header, so it stays sharp on
   high-density screens.

   The mark alone (the pecan without the wordmark) is `BecanMark` — paths
   extracted from the content stream of `Logo.ai` (a PDF file in reality),
   with a measured match to the original of 98.2% intersection. It is used where there is no room
   for the full logo: small discs and icons. */

const RATIO = 753 / 444;

/** The full logo — mark, wordmark and tagline, as in the identity file. */
export function BecanLogo({
  /** Logo height in pixels — the width follows the ratio */
  height = 40,
  /** Dark surfaces get the official white version */
  onDark = false,
  className = "",
  priority = false,
}: {
  height?: number;
  onDark?: boolean;
  className?: string;
  priority?: boolean;
}) {
  const t = useTranslations("Brand");
  return (
    <Image
      src={onDark ? "/brand/becan-logo-light.png" : "/brand/becan-logo.png"}
      alt={t("name")}
      width={Math.round(height * RATIO)}
      height={height}
      priority={priority}
      className={className}
    />
  );
}

/* ————— The mark alone —————

   The paths are **extracted from the identity file**, not drawn in imitation of it: the content
   stream of `Logo.ai` was read and its operations (`m` `l` `c` `v` `h`) translated into
   SVG paths with their coordinates unchanged.

   **Two colors, both from the identity:** the dark line is `currentColor`, so it follows the color
   of the surrounding text and turns white on dark surfaces, and the two arcs are walnut
   (`--bcn-warmth`) — walnut's role is «logo · dividers · illustrations», and this is a logo
   carrying no text.

   The original measures 54.04 × 105.95 points, and the axis is flipped here because the PDF origin is
   at the bottom left and the SVG origin is at the top. */
export function BecanMark({ className = "h-8" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 54.04 105.95"
      className={className}
      /* The height is set from outside and the width follows the ratio */
      style={{ inlineSize: "auto" }}
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
    >
      {/* The PDF origin is at the bottom left — the flip happens here, not in every coordinate */}
      <g transform="translate(-183.125, 357.414) scale(1, -1)">
        {/* The shell */}
        <path
          d="M235.101 320.305 L235.101 276.375 C235.101 263.773,225.192 253.462,213.081 253.462 L207.195 253.462 C195.084 253.462,185.175 263.773,185.175 276.375 L185.175 320.305 C185.175 326.857,187.853 332.786,192.124 336.971 C197.83 342.561,207.163 339.618,209.067 331.708 C209.76 328.827,210.141 325.68,210.141 322.384 C210.141 325.678,210.522 328.823,211.214 331.701 C213.115 339.613,222.453 342.558,228.157 336.966 C232.426 332.781,235.101 326.854,235.101 320.305 Z"
          strokeWidth={4}
        />

        {/* The middle line */}
        <path
          d="M210.138 315.827 L210.138 253.462"
          strokeWidth={4}
          strokeLinecap="round"
        />

        {/* The two walnut arcs — a color independent of the rest of the logo */}
        <g className="text-warmth">
          <path
            d="M199.52 320.265 C199.52 320.265,189.652 294.546,199.52 274.004"
            strokeWidth={4}
            strokeLinecap="round"
          />
          <path
            d="M219.496 320.265 C219.496 320.265,229.364 294.546,219.496 274.004"
            strokeWidth={4}
            strokeLinecap="round"
          />
        </g>

        {/* The cap — fill and stroke on the same path, so it is drawn once */}
        <path
          d="M208.952 346.969 L185.028 350.779 C184.625 350.844,184.642 351.063,185.056 351.146 L208.612 355.88 C208.748 355.908,208.903 355.914,209.04 355.897 L235.225 352.662 C235.658 352.609,235.667 352.38,235.24 352.292 L209.423 346.981 C209.273 346.95,209.099 346.946,208.952 346.969 Z"
          fill="currentColor"
          strokeWidth={3}
          strokeLinejoin="round"
        />

        {/* The tassel */}
        <path
          d="M231.873 352.012 C231.873 352.012,233.051 347.709,231.873 345.168"
          strokeWidth={2}
          strokeLinecap="round"
        />
        <path
          d="M231.873 345.168 L232.487 344.062 L231.259 344.062 Z"
          fill="currentColor"
          strokeWidth={2}
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}
