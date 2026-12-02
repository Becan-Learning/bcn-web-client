import { describe, expect, it } from "vitest";
import { contentCdnDirect, contentCdnUrl, DEV_CONTENT_CDN } from "./cdn-origin";

describe("contentCdnUrl", () => {
  it("reads CONTENT_CDN_URL without trailing slashes or spaces", () => {
    expect(contentCdnUrl({ CONTENT_CDN_URL: " https://cdn.example.com// " })).toBe("https://cdn.example.com");
  });
  it("falls back to the test CDN outside production", () => {
    expect(contentCdnUrl({})).toBe(DEV_CONTENT_CDN);
    expect(contentCdnUrl({ CONTENT_CDN_URL: "  ", NODE_ENV: "development" })).toBe(DEV_CONTENT_CDN);
  });
  it("is required in production", () => {
    expect(() => contentCdnUrl({ NODE_ENV: "production" })).toThrow("CONTENT_CDN_URL is required in production");
    expect(contentCdnUrl({ NODE_ENV: "production", CONTENT_CDN_URL: "https://cdn.example.com" })).toBe("https://cdn.example.com");
  });
});

describe("contentCdnDirect", () => {
  it("is on only for 1", () => {
    expect(contentCdnDirect({ CONTENT_CDN_DIRECT: "1" })).toBe(true);
    expect(contentCdnDirect({ CONTENT_CDN_DIRECT: "true" })).toBe(false);
    expect(contentCdnDirect({})).toBe(false);
  });
});
