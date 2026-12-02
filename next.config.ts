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

const nextConfig: NextConfig = {
  /* `@becan/stage` يحسب مجلد خطوطه الافتراضي بـ`new URL("./fonts/", import.meta.url)`، فيحاول Turbopack
     ضمّ المجلد وحدةً ويفشل البناء. نمرّر مجلد الخطوط صراحةً دائمًا (`loadStageFonts(base)`، يخدمه
     `public/stage-fonts`)، فيبدّل هذا المحمِّل التعبير بمسار ثابت. حلٌّ مؤقّت إلى أن يغلقه إصدار bcn-stage. */
  turbopack: {
    rules: {
      "*.js": {
        condition: { content: /new URL\(["']\.\/fonts\/["'],\s*import\.meta\.url\)/ },
        loaders: ["./scripts/stage-fonts-loader.cjs"],
      },
    },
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
