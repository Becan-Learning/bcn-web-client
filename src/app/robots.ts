import { headers } from "next/headers";
import type { MetadataRoute } from "next";
import { originOf } from "@/lib/seo/origin";
import { PRIVATE_PREFIXES } from "@/lib/seo/sitemap-paths";

/* What is forbidden to the crawler (`PRIVATE_PREFIXES`) in Arabic with no prefix and in English under `/en`. `/api/` and `/cdn/` are excluded from `proxy.ts`, so
   they have no language prefix. */
const DISALLOW = [...PRIVATE_PREFIXES, ...PRIVATE_PREFIXES.map((path) => `/en${path}`), "/api/", "/cdn/"];

/* It reads the request headers (the host), so it is rendered on every request. */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const origin = originOf(await headers());
  return {
    rules: { userAgent: "*", allow: "/", disallow: DISALLOW },
    ...(origin ? { sitemap: `${origin}/sitemap.xml` } : {}),
  };
}
