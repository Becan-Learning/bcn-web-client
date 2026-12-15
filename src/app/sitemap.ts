import { headers } from "next/headers";
import type { MetadataRoute } from "next";
import { originOf } from "@/lib/seo/origin";
import { SITEMAP_PATHS } from "@/lib/seo/sitemap-paths";

/* Arabic has no prefix (`i18n/routing.ts`) and English is under `/en`; and there is no `/en/` for the root. */
const arabic = (path: string) => path;
const english = (path: string) => (path === "/" ? "/en" : `/en${path}`);

/* It reads the request headers (the host), so it is rendered on every request. No `lastModified` or anything else: we have no honest values for it. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = originOf(await headers());
  if (origin === null) return [];
  return SITEMAP_PATHS.flatMap((path) => {
    const ar = `${origin}${arabic(path)}`;
    const en = `${origin}${english(path)}`;
    /* `x-default` is Arabic: as in the `Link` header that next-intl puts on the pages themselves */
    const alternates = { languages: { ar, en, "x-default": ar } };
    return [{ url: ar, alternates }, { url: en, alternates }];
  });
}
