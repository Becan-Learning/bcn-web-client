import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { contentCdnUrl } from "./src/lib/session/cdn-origin";
import { stageVersionFrom } from "./src/lib/session/stage-version";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");
const backendUrl = process.env.BACKEND_URL?.trim().replace(/\/+$/, "");

if (process.env.NODE_ENV === "production" && !backendUrl) {
  throw new Error("BACKEND_URL is required in production");
}

/* محتوى القاعدة (Bunny): المنطقة لا ترسل رأس CORS لملفات `.json`، فيجلبها المتصفح من أصل الصفحة
   عبر `/cdn/*` (ملفات الجلسة وحدها؛ الصوت والصور مباشرةً). تحويل الجلب إلى الشبكة مباشرةً ضبطٌ فقط:
   `CONTENT_CDN_DIRECT=1` حين ترسل CORS. الأصل من `CONTENT_CDN_URL` (مطلوب في الإنتاج). */
const contentCdn = contentCdnUrl();

/* إصدار bcn-stage المضمَّن (من `package.json`): يسمّي مجلد خطوط المسرح، ويبلغه العميل (`NEXT_PUBLIC_STAGE_VERSION`) فيبني منه `STAGE_FONTS_URL` */
const stageVersion = stageVersionFrom(
  (JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8")) as { dependencies: Record<string, string> }).dependencies["@becan/stage"],
);

/* ذاكرة المتصفح لملفات `public/`: Next يخدمها بـ`max-age=0` فيُسأل الخادم عن كلٍّ منها في كل زيارة.
   - `/stage-fonts/<إصدار bcn-stage>/*`: **`immutable` لسنة**. الخطوط مقترنة بالمحرّك الذي يقيس نصّه بها، والمحرّك يُبنى باسم جديد مع كل نشر، فلو
     بقيت أسماء الخطوط واحدة عبر الإصدارات لقرأ طالب عائد محرّكًا جديدًا مع خطوط قديمة من ذاكرته. المجلد باسم الإصدار (`scripts/update-stage.sh`
     ينسخ إليه ويحذف مجلد ما قبله)، فالاسم يتغيّر مع المحتوى.
   - `/brand/*` و`/board/*` و`/slides/*` شعار وسبّورة وصورة اللاندينج: أسماؤها بلا بصمة (يُستبدل الملف بالاسم نفسه) فلا `immutable`؛ لم تتغيّر منذ
     أضيفت (الشعار والسبّورة منذ أول إيداع) وتغيّرها مظهر لا سلوك: أسبوع، ثم شهر يُجدَّد فيه في الخلفية.
   **لكل ملف موجود قاعدته باسمه، لا للمجلد ولا للامتداد.** Next لا يشترط الرأس بحالة الاستجابة: قاعدة على مجلد كاملًا تُلصق رأس أسبوع على صفحة
   404 HTML لـ`/brand` أو `/board/nope` أو `/en/board/x` فيحفظها وسيط أسبوعًا. بالأسماء الموجودة لا يحمل الرأسَ مسارٌ غير موجود ولا مجلد ولا مسار بادئة لغة.
   تُقرأ الأسماء من القرص عند تقييم الإعدادات (البناء، وبدء `next start`)؛ ملف يُضاف بلا بناء جديد لا يرث رأسًا (لا يُخدم أصلًا قبل بناء).
   لا شيء هنا للصفحات ولا لـ`/api` ولا لـ`/cdn` ولا لـ`/_next/static` (Next يجعله `immutable` بنفسه). */
const DAY = 86_400;
const cacheControl = (maxAge: number, staleWhileRevalidate: number) => [
  { key: "Cache-Control", value: `public, max-age=${maxAge}, stale-while-revalidate=${staleWhileRevalidate}` },
];
const immutableForAYear = [{ key: "Cache-Control", value: `public, max-age=${365 * DAY}, immutable` }];
/** أسماء الملفات (لا المجلدات) في `public/<dir>`؛ تُرمى الأسماء التي فيها ما يعني شيئًا في صيغة المسارات (لن يُطابقها مسار حرفي) */
const publicFiles = (dir: string) =>
  readdirSync(join(process.cwd(), "public", dir), { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^[\w.-]+$/.test(entry.name))
    .map((entry) => entry.name);

const nextConfig: NextConfig = {
  /* يقرؤه العميل: `play-session.ts` يبني منه `STAGE_FONTS_URL` */
  env: { NEXT_PUBLIC_STAGE_VERSION: stageVersion },
  async headers() {
    return [
      ...publicFiles(`stage-fonts/${stageVersion}`).map((file) => ({ source: `/stage-fonts/${stageVersion}/${file}`, headers: immutableForAYear })),
      ...["brand", "board", "slides"].flatMap((dir) =>
        publicFiles(dir).map((file) => ({ source: `/${dir}/${file}`, headers: cacheControl(7 * DAY, 30 * DAY) })),
      ),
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
