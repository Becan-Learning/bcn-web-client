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
