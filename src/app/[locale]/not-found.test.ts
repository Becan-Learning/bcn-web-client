import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getTranslations: vi.fn() }));
vi.mock("next-intl/server", () => ({ getTranslations: mocks.getTranslations }));
vi.mock("./not-found-content", () => ({ default: () => null }));

import { generateMetadata } from "./not-found";

const run = (locale: string) => generateMetadata({ params: Promise.resolve({ locale }) });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getTranslations.mockResolvedValue(() => "title");
});

/* بلا لغة صريحة يقرأ `getTranslations` لغة الطلب من الترويسات، فيصير مقطع
   `[locale]` المجهول (`/foo.bar`) 500 بدل 404. */
describe("[locale] not-found metadata", () => {
  it.each(["ar", "en"])("asks for %s explicitly, never from the request", async (locale) => {
    await run(locale);
    expect(mocks.getTranslations).toHaveBeenCalledWith({ locale, namespace: "NotFound" });
  });

  it("falls back to the default locale for an unknown segment such as robots.txt", async () => {
    await run("robots.txt");
    expect(mocks.getTranslations).toHaveBeenCalledWith({ locale: "ar", namespace: "NotFound" });
  });

  it("returns the translated title", async () => {
    await expect(run("en")).resolves.toEqual({ title: "title" });
  });
});
