import { headers } from "next/headers";
import type { MetadataRoute } from "next";
import { originOf } from "@/lib/seo/origin";
import { PRIVATE_PREFIXES } from "@/lib/seo/sitemap-paths";

/* الممنوع على الزاحف (`PRIVATE_PREFIXES`) بالعربية بلا بادئة وبالإنجليزية تحت `/en`. `/api/` و`/cdn/` يخرجان من `proxy.ts` فلا
   بادئة لغة لهما. */
const DISALLOW = [...PRIVATE_PREFIXES, ...PRIVATE_PREFIXES.map((path) => `/en${path}`), "/api/", "/cdn/"];

/* يقرأ ترويسات الطلب (المضيف) فيُرسم عند كل طلب. */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = originOf(await headers());
  return {
    rules: { userAgent: "*", allow: "/", disallow: DISALLOW },
    ...(origin ? { sitemap: `${origin}/sitemap.xml` } : {}),
  };
}
