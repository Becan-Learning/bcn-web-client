import { headers } from "next/headers";
import type { MetadataRoute } from "next";
import { originOf } from "@/lib/seo/origin";
import { SITEMAP_PATHS } from "@/lib/seo/sitemap-paths";

/* العربية بلا بادئة (`i18n/routing.ts`) والإنجليزية تحت `/en`؛ ولا `/en/` للجذر. */
const arabic = (path: string) => path;
const english = (path: string) => (path === "/" ? "/en" : `/en${path}`);

/* يقرأ ترويسات الطلب (المضيف) فيُرسم عند كل طلب. لا `lastModified` ولا غيره: لا قيم صادقة له عندنا. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = originOf(await headers());
  if (origin === null) return [];
  return SITEMAP_PATHS.flatMap((path) => {
    const ar = `${origin}${arabic(path)}`;
    const en = `${origin}${english(path)}`;
    const alternates = { languages: { ar, en } };
    return [{ url: ar, alternates }, { url: en, alternates }];
  });
}
