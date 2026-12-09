import { beforeEach, describe, expect, it, vi } from "vitest";

const headerList = vi.hoisted(() => ({ current: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => headerList.current }));

import robots from "./robots";
import sitemap from "./sitemap";

beforeEach(() => {
  headerList.current = new Headers({ host: "becan.example" });
});

describe("robots", () => {
  it("blocks the private areas in both locales and points to the sitemap on the request host", async () => {
    const result = await robots();
    expect(result.sitemap).toBe("https://becan.example/sitemap.xml");
    const rules = result.rules as { disallow: string[] };
    expect(rules.disallow).toEqual(
      expect.arrayContaining(["/home", "/session/", "/settings", "/checkout", "/en/home", "/en/session/", "/en/settings", "/en/checkout", "/api/", "/cdn/"]),
    );
    expect(rules.disallow).not.toContain("/en/api/");
  });

  it("leaves out the Sitemap line when no host is usable", async () => {
    headerList.current = new Headers({ host: "bad/host" });
    expect((await robots()).sitemap).toBeUndefined();
  });
});

describe("sitemap", () => {
  it("lists every path in both locales with language alternates", async () => {
    const entries = await sitemap();
    expect(entries.length).toBeGreaterThan(0);
    const landing = entries.find((entry) => entry.url === "https://becan.example/");
    expect(landing?.alternates?.languages).toEqual({ ar: "https://becan.example/", en: "https://becan.example/en" });
    const faqEn = entries.find((entry) => entry.url === "https://becan.example/en/faq");
    expect(faqEn?.alternates?.languages).toEqual({ ar: "https://becan.example/faq", en: "https://becan.example/en/faq" });
    expect(entries.every((entry) => entry.url.startsWith("https://becan.example/"))).toBe(true);
  });

  it("is empty when no host is usable", async () => {
    headerList.current = new Headers();
    expect(await sitemap()).toEqual([]);
  });
});
