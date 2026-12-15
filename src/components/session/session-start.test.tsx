// @vitest-environment jsdom
import type { ComponentProps } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../../messages/en.json";
import { SessionComingSoon } from "./session-start";

/* The pre-session screen «قريبًا» (Coming soon): the screen extends under the gesture bar (`viewport-fit=cover`), so its bottom margin is never less than its safe edge */

vi.mock("@/i18n/navigation", () => ({ useRouter: () => ({ push: () => {} }), Link: (props: ComponentProps<"a">) => <a {...props} /> }));

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const intl = (node: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
    {node}
  </NextIntlClientProvider>
);

describe("the screen before a Session", () => {
  it("keeps the coming-soon screen's bottom padding at least the bottom safe-area inset", () => {
    render(intl(<SessionComingSoon courseName="Calculus" courseSlug="calc" chapterNo={3} chapterTitle="Limits" />));
    const main = screen.getByRole("main");
    expect(main.className).toContain("pb-[max(2rem,env(safe-area-inset-bottom))]");
    expect(main.className).not.toMatch(/(^|\s)py-8(\s|$)/);
  });
});
