import { createFetchLoader, type Loader } from "@becan/player";
import { timeoutSignal } from "./timeouts";

/* Base content on the network — the contract: the content bundle spec in the working repo (§1).
   `courses/{course}/ch_{n}/base/chapter.json` points to a version folder for each lesson.
   A published Chapter with no `chapter.json` shows «قريبًا» (Coming soon) and no session is opened for it (architecture §11). */

/** The Chapter id on the network — `ch_{n}` (ADR 0005). */
export const chapterId = (chapterNumber: number) => `ch_${chapterNumber}`;

/** The Chapter's base folder, relative to the storage root. */
export const chapterBasePath = (courseId: string, chapterNumber: number) =>
  `courses/${courseId}/${chapterId(chapterNumber)}/base/`;

/** Bunny answers a missing file with 404, and with 403 under some zone rules: both mean "not published yet". */
const isMissing = (status: number) => status === 404 || status === 403;

/** Is the Base content published? It is read on the server so «قريبًا» (Coming soon) shows from the first paint without downloading the stage: 404 or 403 means "no".
    Anything else (network, a 3-second timeout, 5xx) we open the page and the session handles the failure by retrying. */
export async function hasBaseContent(
  cdnUrl: string,
  courseId: string,
  chapterNumber: number,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const response = await fetchImpl(`${cdnUrl}/${chapterBasePath(courseId, chapterNumber)}chapter.json`, {
      method: "HEAD",
      cache: "no-store",
      signal: AbortSignal.timeout(3_000),
    });
    return !isMissing(response.status);
  } catch {
    return true;
  }
}

/** A file missing on the network (404 or 403, see `isMissing`). */
export class ContentNotFoundError extends Error {}

export type ContentOrigins = {
  /** Used for the JSON files: `/cdn` (a same-origin rewrite) or the network directly. */
  json: string;
  /** Used for audio and images: the network directly. */
  media: string;
};

/**
 * The session loader: JSON from `origins.json` (because the zone does not send CORS for `.json` files), and audio from
 * `origins.media`. The two roots are the same in both reads, so switching to the direct network is a configuration change only.
 */
export function createContentLoader(
  origins: ContentOrigins,
  courseId: string,
  chapterNumber: number,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): Loader {
  const roots = (origin: string) => ({ chapter: `${origin}/${chapterBasePath(courseId, chapterNumber)}`, storage: `${origin}/` });
  const notFound: typeof fetch = async (input, init) => {
    /* `chapter.json` is the only file that gets rewritten (every publish points a lesson at a new version), and the network sends it with a thirty-day `max-age`:
       without `no-cache` the browser returns its old copy, so it is rejected for an old format or old versions are opened. The server is asked for it every time,
       and the version files never change, so they stay in the browser cache */
    /* Each JSON file has a timeout (`timeouts.ts`) that covers reading the body: the player reads it after this function returns, so the signal stays alive. Without it «جارٍ التحضير» (Preparing)
       or loading the lesson and the topic hangs on a stalled connection with no error; the failure becomes «تعذّر الاتصال» (Connection failed) with a fresh attempt */
    const options = { ...init, signal: timeoutSignal("json") };
    const response = await fetchImpl(input, String(input).endsWith("/chapter.json") ? { ...options, cache: "no-cache" } : options);
    if (isMissing(response.status)) throw new ContentNotFoundError(String(input));
    return response;
  };
  const json = createFetchLoader(roots(origins.json), notFound);
  const media = createFetchLoader(roots(origins.media));
  return { json: json.json, audioUrl: media.audioUrl };
}

/** The lesson image URL — `courses/{course}/images/{id}.webp` (ADR 0012). */
export const contentImageUrl = (mediaOrigin: string, courseId: string, imageId: string) =>
  `${mediaOrigin}/courses/${courseId}/images/${imageId}.webp`;
