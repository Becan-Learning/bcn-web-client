import type { ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { createTranslator } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import CoursesLoading from "@/app/[locale]/courses/loading";
import HomeLoading from "@/app/[locale]/home/loading";
import CourseLoading from "@/app/[locale]/c/[code]/loading";
import SessionLoading from "@/app/[locale]/session/[code]/[n]/loading";
import { Skeleton } from "@/components/becan/skeleton";
import { SettingsSkeleton } from "@/app/[locale]/settings/skeleton";

vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace: string) => createTranslator({ locale: "ar", messages: ar, namespace: namespace as "Loading" }),
}));
vi.mock("@/components/becan/kit", () => ({
  Section: ({ children }: { children: ReactNode }) => <section>{children}</section>,
}));
vi.mock("@/components/becan/site-chrome", () => ({
  PageShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  SiteHeader: () => <header />,
}));

async function html(ui: ReactNode) {
  const stream = await renderToReadableStream(ui);
  await stream.allReady;
  return new Response(stream).text();
}

describe("loading skeletons", () => {
  it.each([
    ["courses", CoursesLoading],
    ["home", HomeLoading],
    ["course", CourseLoading],
    ["session", SessionLoading],
    ["settings", SettingsSkeleton],
  ])("%s announces loading once, politely, with a message from the catalog and no other text", async (_, Loading) => {
    const out = await html(<Loading />);
    expect(out.match(/role="status"/g)).toHaveLength(1);
    expect(out).toContain(`>${ar.Loading.status}<`);
    expect(out.replace(/<[^>]*>/g, "")).toBe(ar.Loading.status);
  });
  it("keeps the placeholder blocks out of the accessibility tree", async () => {
    const out = await html(<CoursesLoading />);
    const blocks = out.match(/<div[^>]*animate-pulse[^>]*>/g) ?? [];
    expect(blocks.length).toBeGreaterThan(0);
    for (const block of blocks) expect(block).toContain('aria-hidden="true"');
  });
  it("only pulses when the visitor has not asked for reduced motion", async () => {
    const out = await html(<HomeLoading />);
    expect(out).toContain("motion-safe:animate-pulse");
    expect(out).not.toMatch(/[" ]animate-pulse/);
  });
  it("paints the session skeleton on the dark session surface, with no site header", async () => {
    const out = await html(<SessionLoading />);
    expect(out).toContain('data-theme="dark" data-surface="session"');
    expect(out).not.toContain("<header />");
  });
  it("keeps a main landmark on the session skeleton that is not hidden, with every decorative block hidden inside it", async () => {
    const out = await html(<SessionLoading />);
    const main = out.match(/<main[^>]*>/)![0];
    expect(main).not.toContain("aria-hidden");
    const blocks = out.match(/<div[^>]*animate-pulse[^>]*>/g) ?? [];
    expect(blocks.length).toBeGreaterThan(0);
    for (const block of blocks) expect(block).toContain('aria-hidden="true"');
    expect(out).not.toMatch(/<div[^>]*aria-hidden="true"[^>]*><div/);
  });
  it("paints the blocks on the dark surface from the shared Skeleton, with the surface tone", async () => {
    const out = await html(<SessionLoading />);
    expect(out).toContain("bg-surface");
    expect(out).not.toContain("bg-tint-aubergine");
    const light = await html(<Skeleton />);
    expect(light).toContain("bg-tint-aubergine");
    expect(light).not.toContain("bg-surface");
  });
  it("has both languages' messages", () => {
    expect(en.Loading.status).toBeTruthy();
    expect(Object.keys(en.Loading)).toEqual(Object.keys(ar.Loading));
  });
});
