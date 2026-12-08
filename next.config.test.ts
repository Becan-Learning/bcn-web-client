import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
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

/* ملفات `public/`: ذاكرة محدودة لا `immutable` لما أسماؤه بلا بصمة، وللملفات الموجودة فعلًا باسمها لا للمجلد: Next لا يشترط حالة الاستجابة،
   فمسار مجلد أو اسم غير موجود يردّ صفحة 404 HTML ويحمل الرأس نفسه فيحفظ وسيط 404 أسبوعًا. وخطوط المسرح في مجلد باسم إصدار المحرّك فلا تبقى منها
   نسخة قديمة بجانب محرّك جديد: `immutable`. */
describe("cache headers for public files", () => {
  const cacheOf = async (path: string) => {
    const response = await unstable_getResponseFromNextConfig({ url: `https://becan.test${path}`, nextConfig });
    return response.headers.get("cache-control");
  };
  const stageVersion = JSON.parse(readFileSync("node_modules/@becan/stage/package.json", "utf8")).version as string;
  const filesIn = (dir: string) => readdirSync(join("public", dir), { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name);
  const WEEK = "public, max-age=604800, stale-while-revalidate=2592000";

  it("names the stage fonts' folder after the installed bcn-stage and ships them in it, and nowhere else", () => {
    expect(nextConfig.env?.NEXT_PUBLIC_STAGE_VERSION).toBe(stageVersion);
    expect(filesIn(`stage-fonts/${stageVersion}`).sort()).toEqual(readdirSync("node_modules/@becan/stage/dist/fonts").sort());
    expect(readdirSync("public/stage-fonts")).toEqual([stageVersion]);
  });

  it("keeps every stage font for a year, as immutable, in the folder that carries the version", async () => {
    for (const file of filesIn(`stage-fonts/${stageVersion}`)) {
      expect(await cacheOf(`/stage-fonts/${stageVersion}/${file}`)).toBe("public, max-age=31536000, immutable");
    }
  });

  it.each(["/board", "/brand", "/slides"])("gives every file that exists in %s the week-and-month header", async (dir) => {
    const files = filesIn(dir);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) expect(await cacheOf(`${dir}/${file}`)).toBe(WEEK);
  });

  it.each(["/brand/becan-logo.png", "/board/chalkboard-800.avif", "/slides/hero-slide-7.webp"])("keeps %s for a week and refreshes it for a month", async (path) => {
    expect(await cacheOf(path)).toBe(WEEK);
  });

  it("never marks the unversioned files immutable (they are replaced under the same name)", async () => {
    for (const dir of ["/brand", "/board", "/slides"]) {
      for (const file of filesIn(dir)) expect(await cacheOf(`${dir}/${file}`)).not.toContain("immutable");
    }
  });

  it.each([
    "/brand", "/brand/", "/brand/missing.png", "/board", "/board/nope", "/board/missing.avif", "/board/chalkboard-800.avif/extra", "/slides/missing.pdf",
    "/stage-fonts", "/stage-fonts/", `/stage-fonts/${"0.0.0"}/ibm-plex-sans-arabic-arabic-400-normal.woff2`, "/stage-fonts/ibm-plex-sans-arabic-arabic-400-normal.woff2",
    "/stage-fonts/missing.woff2", "/en/board/chalkboard-800.avif", "/en/brand/becan-logo.png", "/en/board/x",
  ])("gives %s nothing, so a 404 page for it is never kept by a cache", async (path) => {
    expect(await cacheOf(path)).toBeNull();
  });

  it("gives nothing for a file that is not there in the stage fonts' own folder either", async () => {
    expect(await cacheOf(`/stage-fonts/${stageVersion}/missing.woff2`)).toBeNull();
    expect(await cacheOf(`/stage-fonts/${stageVersion}`)).toBeNull();
    expect(await cacheOf(`/stage-fonts/${stageVersion}/`)).toBeNull();
  });

  it.each(["/", "/session/calc/3", "/api/v1/sessions", "/cdn/courses/demo-ifrs/ch_18/base/chapter.json", "/_next/static/chunks/a.js", "/en/plans"])(
    "adds nothing to %s",
    async (path) => {
      expect(await cacheOf(path)).toBeNull();
    },
  );
});
