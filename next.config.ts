import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { contentCdnUrl } from "./src/lib/session/cdn-origin";
import { stageVersionFrom } from "./src/lib/session/stage-version";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");
const backendUrl = process.env.BACKEND_URL?.trim().replace(/\/+$/, "");

if (process.env.NODE_ENV === "production" && !backendUrl) {
  throw new Error("BACKEND_URL is required in production");
}

/* Base content (Bunny): the zone does not send the CORS header for `.json` files, so the browser fetches them from the page origin
   through `/cdn/*` (session files only; audio and images go directly). Switching the fetch to go straight to the network is a setting only:
   `CONTENT_CDN_DIRECT=1` once the zone sends CORS. The origin comes from `CONTENT_CDN_URL` (required in production). */
const contentCdn = contentCdnUrl();

/* The bundled bcn-stage version (from `package.json`): it names the stage fonts folder, and the client receives it (`NEXT_PUBLIC_STAGE_VERSION`) and builds `STAGE_FONTS_URL` from it */
const stageVersion = stageVersionFrom(
  (JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8")) as { dependencies: Record<string, string> }).dependencies["@becan/stage"],
);

/* Browser cache for `public/` files: Next serves them with `max-age=0`, so the server is asked about each one on every visit.
   - `/stage-fonts/<bcn-stage version>/*`: **`immutable` for a year**. The fonts are tied to the engine that measures its text with them, and the engine is built under a new name with every release, so if
     the font names stayed the same across versions, a returning student would read a new engine with old fonts from their cache. The folder is named after the version (`scripts/update-stage.sh`
     copies into it and deletes the previous version's folder), so the name changes with the content.
   - `/brand/*`, `/board/*` and `/slides/*` (logo, board and landing image): their names carry no content hash (a file is replaced under the same name), so not `immutable`; they have not changed since
     they were added (the logo and board since the first commit) and a change would be visual, not behavioural: one week, then a month during which they are refreshed in the background.
   **Each existing file gets its own rule by name, not the folder and not the extension.** Next does not condition the header on the response status: a rule on a whole folder would attach a one-week header to the HTML
   404 page for `/brand`, `/board/nope` or `/en/board/x`, and an intermediary would cache it for a week. With existing names only, no missing path, folder or language-prefixed path carries the header.
   The names are read from disk when the config is evaluated (the build, and `next start` startup); a file added without a new build inherits no header (it is not served at all before a build).
   Nothing here for pages, `/api`, `/cdn` or `/_next/static` (Next makes that `immutable` by itself). */
const DAY = 86_400;
const cacheControl = (maxAge: number, staleWhileRevalidate: number) => [
  { key: "Cache-Control", value: `public, max-age=${maxAge}, stale-while-revalidate=${staleWhileRevalidate}` },
];
const immutableForAYear = [{ key: "Cache-Control", value: `public, max-age=${365 * DAY}, immutable` }];
/** Names of the files (not folders) in `public/<dir>`; names containing anything meaningful in path pattern syntax are dropped (a literal path would not match them) */
const publicFiles = (dir: string) =>
  readdirSync(join(process.cwd(), "public", dir), { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^[\w.-]+$/.test(entry.name))
    .map((entry) => entry.name);

const nextConfig: NextConfig = {
  /* Read by the client: `play-session.ts` builds `STAGE_FONTS_URL` from it */
  env: { NEXT_PUBLIC_STAGE_VERSION: stageVersion },
  async headers() {
    return [
      ...publicFiles(`stage-fonts/${stageVersion}`).map((file) => ({ source: `/stage-fonts/${stageVersion}/${file}`, headers: immutableForAYear })),
      ...["brand", "board", "slides"].flatMap((dir) =>
        publicFiles(dir).map((file) => ({ source: `/${dir}/${file}`, headers: cacheControl(7 * DAY, 30 * DAY) })),
      ),
    ];
  },
  async rewrites() {
    return [{
      source: "/api/auth/:path*",
      destination: `${backendUrl || "http://localhost:3000"}/api/auth/:path*`,
    }, {
      source: "/api/v1/:path*",
      destination: `${backendUrl || "http://localhost:3000"}/api/v1/:path*`,
    }, {
      source: "/cdn/:path*",
      destination: `${contentCdn}/:path*`,
    }];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "snd-zone.b-cdn.net", // Allows all Supabase storage domains
        pathname: "/**",
      },
    ],
  },
};

export default withNextIntl(nextConfig);
