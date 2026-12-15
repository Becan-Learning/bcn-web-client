/* Code that loads after the page (the room contract schema, `livekit-client`, the PDF viewer) can fail to load: a deploy during a Session may have removed the old build's chunk
   files (the web client is on Vercel's Hobby plan, which does not keep them). `LateLoadError` tells such a failure apart from a network or server one, so the screen can offer a
   page reload. The recovery is a reload on the student's click and never an automatic one: nothing here reloads the page. (Turbopack on Next 16.5 retries a failed chunk once and
   then forgets it, but the retry has already failed by the time the error reaches us, and a reload is the one thing that fetches the new build's chunks.) */

export class LateLoadError extends Error {
  constructor(readonly what: string, options?: { cause?: unknown }) {
    super(`Loading ${what} failed`, options);
    this.name = "LateLoadError";
  }
}

/** Runs a dynamic `import()` and turns its rejection into a `LateLoadError` (logged once, with the original as its cause). */
export async function lateImport<T>(what: string, load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    console.error(`Failed to load ${what}:`, error);
    throw new LateLoadError(what, { cause: error });
  }
}
