// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { WHATSAPP } from "@/lib/data/support";
import { TopBar } from "./top-bar";

afterEach(cleanup);

function mount(locale: "ar" | "en", phase: "idle" | "cut" | "live", exit?: "leave" | "end") {
  const messages = locale === "ar" ? ar : en;
  return render(
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <TopBar phase={phase} courseName="Calculus" chapterNo={3} exit={exit} onExit={() => {}} />
    </NextIntlClientProvider>,
  );
}

/* The full name is text for the reader (`sr-only`) and `title`, not `aria-label`: the visible name on `wide` («مساعدة») matches what is seen */
const supportLink = () => screen.getByRole("link", { name: new RegExp(en.Session.supportLabel) });

describe("TopBar support link", () => {
  it.each(["idle", "cut", "live"] as const)("opens WhatsApp in a new tab in %s", (phase) => {
    mount("en", phase);
    const link = supportLink();
    expect(link.getAttribute("href")).toContain(`https://wa.me/${WHATSAPP}?text=`);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.getAttribute("title")).toBe(en.Session.supportLabel);
  });

  it("prefills the course and chapter number in both locales", () => {
    const text = (locale: "ar" | "en") => {
      mount(locale, "live");
      const href = screen.getByRole("link").getAttribute("href") ?? "";
      cleanup();
      return decodeURIComponent(href.match(/\?text=(.+)$/)?.[1] ?? "");
    };
    expect(text("en")).toBe("Hello, I have a question during my session: Calculus, chapter 3");
    expect(text("ar")).toBe("السلام عليكم، عندي سؤال أثناء حصة Calculus — الفصل 3");
  });

  it("names the link for a screen reader and shows the short word Help on a wide screen", () => {
    mount("en", "live");
    const link = supportLink();
    expect(link.textContent).toContain(en.Session.supportLabel);
    expect(link.textContent).toContain(en.Session.help);
  });

  it("keeps the support link and the exit button touch-sized (44px) alike", () => {
    mount("ar", "idle");
    const exit = screen.getByRole("button");
    const link = screen.getByRole("link");
    for (const control of [exit, link]) {
      expect(control.className).toContain("h-11");
      expect(control.className).toContain("w-11");
    }
  });
});

describe("TopBar exit", () => {
  it("is the first control, labelled Exit by default (before a session is open)", () => {
    mount("en", "idle");
    const exit = screen.getByRole("button", { name: en.Session.exit });
    expect(exit.getAttribute("title")).toBe(en.Session.exit);
    expect(screen.queryByRole("button", { name: en.Session.end })).toBeNull();
    const controls = screen.getAllByRole("button");
    expect(controls[0]).toBe(exit);
  });

  it("is labelled End session when it ends a running session", () => {
    mount("en", "live", "end");
    const exit = screen.getByRole("button", { name: en.Session.end });
    expect(exit.getAttribute("title")).toBe(en.Session.end);
    expect(screen.queryByRole("button", { name: en.Session.exit })).toBeNull();
  });
});

describe("TopBar before a session opens", () => {
  it("announces the preparing state as a live status and says nothing when idle", () => {
    mount("en", "idle");
    expect(screen.getByRole("status").textContent).toBe("");
    cleanup();
    mount("en", "cut");
    expect(screen.getByRole("status").textContent).toBe(en.Session.phase.cut);
  });
});

describe("TopBar in the lesson", () => {
  const inLesson = (arrangement: "wide" | "tablet" | "phone", supportHint = false) =>
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <TopBar
          phase="live" courseName="Calculus" chapterNo={3} exit="end" onExit={() => {}} supportHint={supportHint}
          session={{ arrangement, kicker: "Ch. 3 · Lesson 1 · Topic 2 of 3", title: "Accrual basis", lang: "en" }}
        />
      </NextIntlClientProvider>,
    );

  it("says the course and the position on a wide screen, and keeps the topic title for the screen reader", () => {
    inLesson("wide");
    const bar = screen.getByRole("banner");
    expect(bar.textContent).toContain("CalculusCh. 3 · Lesson 1 · Topic 2 of 3");
    expect(screen.getByRole("heading", { level: 1, name: "Accrual basis" }).className).toBe("sr-only");
  });

  it.each(["tablet", "phone"] as const)("shows the topic title under the position on a %s", (arrangement) => {
    inLesson(arrangement);
    expect(screen.getByRole("heading", { level: 1, name: "Accrual basis" }).className).not.toContain("sr-only");
    expect(screen.getByRole("banner").textContent).not.toContain("Calculus");
  });

  it("has no explanation status and no explanation language in it: the bar and the outline have them", () => {
    inLesson("wide");
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("banner").textContent).not.toContain(en.Session.explainedIn.en);
  });

  it("leaves support to the outline's sheet on a phone", () => {
    inLesson("phone");
    expect(supportLink().parentElement!.className).toContain("hidden");
    expect(supportLink().parentElement!.className).toMatch(/wide:flex tablet:flex/);
  });
});
