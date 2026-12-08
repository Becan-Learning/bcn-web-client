import { describe, expect, it } from "vitest";
import { getRedirectUrl, getRewrittenUrl, unstable_getResponseFromNextConfig } from "next/experimental/testing/server";
import nextConfig from "./next.config";

/* صفحات الأسعار والدفع التجريبي والفواتير والاسترجاع حيّة، فلا تحويل
   من الإعدادات يسبق الوسيط. */
describe("payment routes", () => {
  it.each(["", "/en"].flatMap((prefix) => [
    "/plans",
    "/checkout?plan=lite",
    "/checkout/result?s=success&plan=lite",
    "/settings/invoices",
    "/settings/invoices/inv-1",
    "/refunds",
    "/settings/subscription",
    "/terms",
  ].map((path) => prefix + path)))("leaves %s reachable without a config redirect", async (path) => {
    const response = await unstable_getResponseFromNextConfig({
      url: `https://becan.test${path}`,
      nextConfig,
    });

    expect(getRedirectUrl(response)).toBeNull();
  });
});

/* ملفات محتوى القاعدة: المنطقة لا ترسل CORS لملفات `.json`، فتُجلب من أصل الصفحة عبر `/cdn/*`. */
describe("content CDN rewrite", () => {
  it("serves /cdn/* from the content CDN under the same path", async () => {
    const response = await unstable_getResponseFromNextConfig({
      url: "https://becan.test/cdn/courses/demo-ifrs/ch_18/base/chapter.json",
      nextConfig,
    });

    expect(getRewrittenUrl(response)).toBe("https://bcn-test.b-cdn.net/courses/demo-ifrs/ch_18/base/chapter.json");
  });
});

/* ملفات `public/`: ذاكرة محدودة لا `immutable` (أسماؤها بلا بصمة)، وللمجلدات الأربعة وحدها. */
describe("cache headers for public files", () => {
  const cacheOf = async (path: string) => {
    const response = await unstable_getResponseFromNextConfig({ url: `https://becan.test${path}`, nextConfig });
    return response.headers.get("cache-control");
  };

  it("keeps the stage fonts for a day and refreshes them in the background for a week", async () => {
    expect(await cacheOf("/stage-fonts/ibm-plex-sans-arabic-arabic-400-normal.woff2")).toBe("public, max-age=86400, stale-while-revalidate=604800");
  });

  it.each(["/brand/becan-logo.png", "/board/chalkboard-800.avif", "/slides/hero-slide-7.webp"])("keeps %s for a week and refreshes it for a month", async (path) => {
    expect(await cacheOf(path)).toBe("public, max-age=604800, stale-while-revalidate=2592000");
  });

  it("never marks them immutable (the files are replaced under the same name)", async () => {
    for (const path of ["/stage-fonts/a.woff2", "/brand/a.png", "/board/a.avif", "/slides/a.webp"]) {
      expect(await cacheOf(path)).not.toContain("immutable");
    }
  });

  it.each(["/", "/session/calc/3", "/api/v1/sessions", "/cdn/courses/demo-ifrs/ch_18/base/chapter.json", "/_next/static/chunks/a.js", "/en/plans"])(
    "adds nothing to %s",
    async (path) => {
      expect(await cacheOf(path)).toBeNull();
    },
  );
});
