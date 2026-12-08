import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { contentCdnUrl } from "./src/lib/session/cdn-origin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");
const backendUrl = process.env.BACKEND_URL?.trim().replace(/\/+$/, "");

if (process.env.NODE_ENV === "production" && !backendUrl) {
  throw new Error("BACKEND_URL is required in production");
}

/* محتوى القاعدة (Bunny): المنطقة لا ترسل رأس CORS لملفات `.json`، فيجلبها المتصفح من أصل الصفحة
   عبر `/cdn/*` (ملفات الجلسة وحدها؛ الصوت والصور مباشرةً). تحويل الجلب إلى الشبكة مباشرةً ضبطٌ فقط:
   `CONTENT_CDN_DIRECT=1` حين ترسل CORS. الأصل من `CONTENT_CDN_URL` (مطلوب في الإنتاج). */
const contentCdn = contentCdnUrl();

/* ذاكرة المتصفح لملفات `public/`: Next يخدمها بـ`max-age=0` فيُسأل الخادم عن كلٍّ منها في كل زيارة. أسماؤها بلا بصمة محتوى (يُستبدل الملف
   بالاسم نفسه) فلا `immutable`؛ لكلٍّ مدّة محدودة مع `stale-while-revalidate` يخدم القديم ويجدّد في الخلفية:
   - `/stage-fonts/*` يستبدلها `scripts/update-stage.sh` (`rm -rf` ثم نسخ) عند كل ترقية لـbcn-stage، وهي لا تتغيّر بينها (لم يتغيّر مجلدها في
     git إلا مرة واحدة رغم ترقيات bcn-stage المتتالية من 0.2.0 إلى 0.9.0). وهي مقترنة بإصدار المحرّك الذي يقيس نصّه بها، فالمدّة قصيرة: يوم، ثم أسبوع يُجدَّد فيه في الخلفية.
   - `/brand/*` و`/board/*` و`/slides/*` شعار وسبّورة وصورة اللاندينج: لم تتغيّر منذ أضيفت (الشعار والسبّورة منذ أول إيداع) وتغيّرها مظهر لا
     سلوك؛ أسبوع، ثم شهر يُجدَّد فيه في الخلفية.
   لا شيء هنا للصفحات ولا لـ`/api` ولا لـ`/cdn` ولا لـ`/_next/static` (Next يجعله `immutable` بنفسه). */
const DAY = 86_400;
const cacheControl = (maxAge: number, staleWhileRevalidate: number) => [
  { key: "Cache-Control", value: `public, max-age=${maxAge}, stale-while-revalidate=${staleWhileRevalidate}` },
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      { source: "/stage-fonts/:path*", headers: cacheControl(DAY, 7 * DAY) },
      ...["/brand/:path*", "/board/:path*", "/slides/:path*"].map((source) => ({ source, headers: cacheControl(7 * DAY, 30 * DAY) })),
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
