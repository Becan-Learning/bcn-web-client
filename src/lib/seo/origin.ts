/* The site origin (`https://host`) from the request itself: it has no environment variable, and the sitemap must count only
   links of the host it is served from, so deriving it from the request is correct by construction. Used by `robots.ts` and `sitemap.ts`. */

type HeaderGetter = Pick<Headers, "get">;

/* An ordinary `host[:port]` only: letters, digits, dots and hyphens. Any other value (a path · `?` · `<` · whitespace) is never written
   to the output, because the header comes from the visitor. */
const HOST = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*(?::\d{1,5})?$/i;

/* Proxies join values with a comma; the first is what the first proxy saw (closest to the browser). */
function first(value: string | null): string {
  return (value ?? "").split(",")[0].trim();
}

function hostOf(headers: HeaderGetter): string | null {
  for (const name of ["x-forwarded-host", "host"]) {
    const value = first(headers.get(name));
    if (HOST.test(value)) return value.toLowerCase();
  }
  return null;
}

/* `null` when there is no valid host: the `Sitemap:` line is left out and the sitemap is left empty rather than guessing.
   The protocol is always `https` except for the local host: `x-forwarded-proto` cannot be relied on, because Next fills it in itself when it is absent
   (`http` behind a TLS proxy that does not send it), and a sitemap served over `https` that lists `http` links is rejected. */
export function originOf(headers: HeaderGetter): string | null {
  const host = hostOf(headers);
  if (host === null) return null;
  const hostname = host.replace(/:\d+$/, "");
  const local = hostname === "localhost" || hostname === "127.0.0.1";
  return `${local ? "http" : "https"}://${host}`;
}
