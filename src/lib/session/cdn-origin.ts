/* Content network origin (Bunny pull zone) — Base content: `courses/{course}/{chapter}/base/…`.

   Only the server reads it, and not as `NEXT_PUBLIC_`: `next.config.ts` builds the `/cdn/*` rewrite from it, and the page passes it to the session
   for audio and image URLs and for probing `chapter.json`. **The rewrite is fixed at build time** (changing `CONTENT_CDN_URL` needs a new build
   for the JSON files to follow it), while the audio and image origin, the probe and the `CONTENT_CDN_DIRECT` mode are read at run time.
   No project files are imported here so that `next.config.ts` can import it by a relative path. */

/** The test network — used in development only, when the variable is not set. */
export const DEV_CONTENT_CDN = "https://bcn-test.b-cdn.net";

export function contentCdnUrl(env: Record<string, string | undefined> = process.env): string {
  const url = env.CONTENT_CDN_URL?.trim().replace(/\/+$/, "");
  if (url) return url;
  if (env.NODE_ENV === "production") throw new Error("CONTENT_CDN_URL is required in production");
  return DEV_CONTENT_CDN;
}

/** `CONTENT_CDN_DIRECT=1` (run time): the browser fetches JSON files from the network directly when it sends a CORS header for them, so `/cdn/*` is not used. */
export function contentCdnDirect(env: Record<string, string | undefined> = process.env): boolean {
  return env.CONTENT_CDN_DIRECT?.trim() === "1";
}
