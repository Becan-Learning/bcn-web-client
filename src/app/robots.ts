import { headers } from "next/headers";
import type { MetadataRoute } from "next";
import { originOf } from "@/lib/seo/origin";

/* الممنوع على الزاحف: ما يتطلّب دخولًا أو يخصّ الدفع، بالعربية بلا بادئة وبالإنجليزية تحت `/en`.
   `/settings` بلا شرطة أخيرة ليشمل الصفحة الرئيسة للإعدادات، و`/checkout` يشمل `/checkout/result`.
   `/api/` و`/cdn/` يخرجان من `proxy.ts` فلا بادئة لغة لهما. */
const PRIVATE = ["/home", "/session/", "/settings", "/checkout"];
const DISALLOW = [...PRIVATE, ...PRIVATE.map((path) => `/en${path}`), "/api/", "/cdn/"];

/* يقرأ ترويسات الطلب (المضيف) فيُرسم عند كل طلب. */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = originOf(await headers());
  return {
    rules: { userAgent: "*", allow: "/", disallow: DISALLOW },
    ...(origin ? { sitemap: `${origin}/sitemap.xml` } : {}),
  };
}
