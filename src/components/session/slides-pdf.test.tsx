// @vitest-environment jsdom
import { useEffect, type ReactNode } from "react";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { SlidesPdf, type SlidesExplain } from "./slides-pdf";
import { SlidesPane } from "./slides-pane";

/* لوح السلايدات الحقيقي، وreact-pdf مستبدل عند حدّ الوحدة: الملف «يُحمَّل» حين يقرّر الاختبار، والصفحة عنصر يقول رقمها. */

const pdf = vi.hoisted(() => ({ pages: 6, ready: true, listeners: new Set<() => void>() }));
vi.mock("react-pdf", () => ({
  pdfjs: { GlobalWorkerOptions: {} },
  Document: ({ onLoadSuccess, loading, children, className }: { onLoadSuccess: (doc: unknown) => void; loading: ReactNode; children: ReactNode; className?: string }) => {
    useEffect(() => {
      if (pdf.ready) onLoadSuccess({ numPages: pdf.pages, getPage: async () => ({ getViewport: () => ({ width: 4, height: 3 }) }) });
    }, [onLoadSuccess]);
    return <div className={className}>{pdf.ready ? children : loading}</div>;
  },
  Page: ({ pageNumber }: { pageNumber: number }) => <span data-testid={`page-${pageNumber}`} />,
}));

beforeEach(() => {
  pdf.ready = true;
  vi.stubGlobal("ResizeObserver", class {
    constructor(private readonly cb: (entries: { contentRect: { width: number; height: number } }[]) => void) {}
    observe() { this.cb([{ contentRect: { width: 300, height: 225 } }]); }
    disconnect() {}
  });
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  Element.prototype.scrollBy = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mount(tutorPage: number | null, locale: "ar" | "en" = "en", explain?: SlidesExplain) {
  const tree = (page: number | null) => (
    <NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="UTC">
      <SlidesPdf url="/cdn/courses/c/ch_1/base/sources/deck.pdf" tutorPage={page} explain={explain} />
    </NextIntlClientProvider>
  );
  const view = render(tree(tutorPage));
  return { rerender: (page: number | null) => view.rerender(tree(page)) };
}
const card = (n: number) => screen.getByRole("button", { name: `Slide ${n}` });
const current = () => screen.getAllByRole("button").filter((b) => b.getAttribute("aria-current") === "true");

describe("the slides pane", () => {
  it("lists every page and marks the tutor's page Now, its number and Enlarge in a row above the page, not over it", () => {
    mount(3);
    expect(within(screen.getByRole("list", { name: en.Session.slides })).getAllByRole("listitem")).toHaveLength(6);
    expect(current()).toEqual([card(3)]);
    const item = card(3).closest("li")!;
    const header = within(item).getByText(en.Session.Slides.now).closest("div")!;
    expect(header.contains(card(3))).toBe(false);
    expect(within(header).getByRole("button", { name: "Enlarge slide 3" })).toBeTruthy();
    expect(header.className).not.toMatch(/absolute/);
    expect(screen.getAllByText(en.Session.Slides.now)).toHaveLength(1);
  });

  it("follows the tutor's page when it changes", () => {
    const view = mount(3);
    view.rerender(5);
    expect(current()).toEqual([card(5)]);
    expect(within(card(5).closest("li")!).getByText(en.Session.Slides.now)).toBeTruthy();
  });

  it("holds the student's pick while the tutor stays on the same page, and lets it go when the page changes", async () => {
    const view = mount(3);
    await userEvent.click(card(1));
    /* اختيار الطالب إطار محايد، و«الآن» باقٍ على صفحة الشرح */
    expect(card(1).parentElement!.className).toContain("border-ink-2");
    expect(within(card(3).closest("li")!).getByText(en.Session.Slides.now)).toBeTruthy();
    view.rerender(3);
    expect(card(1).parentElement!.className).toContain("border-ink-2");
    view.rerender(4);
    expect(card(1).parentElement!.className).not.toContain("border-ink-2");
    expect(current()).toEqual([card(4)]);
  });

  it("says it is loading until the file has loaded", () => {
    pdf.ready = false;
    mount(2);
    expect(screen.getByText(en.Session.loadingSlides)).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("starts on page 1 with the warm frame and no Now when the tutor has no page", () => {
    mount(null);
    expect(current()).toEqual([card(1)]);
    expect(screen.queryByText(en.Session.Slides.now)).toBeNull();
  });

  it("uses Latin digits in Arabic", () => {
    mount(2, "ar");
    expect(screen.getByRole("button", { name: "السلايد 2" })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/[٠-٩]/);
  });
});

describe("Explain slide", () => {
  /* pages 1, 2 and 5 are taught (by Topics of different titles); 3 and 4 are not, or only by the playing Topic */
  const taught: Record<number, { lesson: string; topic: string; title: string }> = {
    1: { lesson: "l1", topic: "a", title: "Alpha" },
    2: { lesson: "l1", topic: "b", title: "Beta" },
    5: { lesson: "l2", topic: "c", title: "Gamma" },
  };
  const setup = (locale: "ar" | "en" = "en") => {
    const onExplain = vi.fn();
    const targetFor = vi.fn((page: number) => taught[page] ?? null);
    const view = mount(3, locale, { targetFor, onExplain });
    return { onExplain, targetFor, ...view };
  };
  const explainButtons = () => screen.queryAllByRole("button", { name: new RegExp(`^${en.Session.Slides.explain}`) });

  it("is on no card until the student picks one, and never on the tutor's own Slide", async () => {
    setup();
    expect(explainButtons()).toHaveLength(0);
    await userEvent.click(card(3));
    expect(explainButtons()).toHaveLength(0);
  });

  it("is only on the picked card, in the thin row above the page, and moves with the pick", async () => {
    setup();
    await userEvent.click(card(1));
    const [button] = explainButtons();
    expect(explainButtons()).toHaveLength(1);
    const item = card(1).closest("li")!;
    const header = within(item).getByText(en.Session.Slides.explain).closest("div")!;
    expect(header.contains(button!)).toBe(true);
    expect(header.contains(card(1))).toBe(false);
    expect(header.className).not.toMatch(/absolute/);
    await userEvent.click(card(2));
    expect(explainButtons()).toHaveLength(1);
    expect(within(card(2).closest("li")!).getByRole("button", { name: /Explain slide/ })).toBeTruthy();
    expect(within(card(1).closest("li")!).queryByRole("button", { name: /Explain slide/ })).toBeNull();
  });

  it("says Explain slide, names the Topic it starts at in its accessible name and tooltip, and is not amber", async () => {
    setup();
    await userEvent.click(card(2));
    const button = screen.getByRole("button", { name: "Explain slide — starts at: Beta" });
    expect(button.textContent).toBe("Explain slide");
    expect(button.getAttribute("title")).toBe("Explain slide — starts at: Beta");
    expect(button.innerHTML).not.toMatch(/amber/);
    expect(button.innerHTML).toContain("bg-ink");
  });

  it("speaks Arabic with the Topic title in the Explanation language", async () => {
    const onExplain = vi.fn();
    mount(3, "ar", { targetFor: (page) => (page === 1 ? { lesson: "l1", topic: "a", title: "الألف" } : null), onExplain });
    await userEvent.click(screen.getByRole("button", { name: "السلايد 1" }));
    const button = screen.getByRole("button", { name: "اشرح السلايد — يبدأ من: الألف" });
    expect(button.textContent).toBe("اشرح السلايد");
  });

  it("is hidden when no Topic teaches the page or the playing Topic does (the lookup says null)", async () => {
    const { targetFor } = setup();
    await userEvent.click(card(4));
    expect(targetFor).toHaveBeenCalledWith(4);
    expect(explainButtons()).toHaveLength(0);
    await userEvent.click(card(5));
    expect(explainButtons()).toHaveLength(1);
  });

  it("is hidden when the pane is given no way to explain", async () => {
    mount(3);
    await userEvent.click(card(1));
    expect(explainButtons()).toHaveLength(0);
  });

  it("jumps to the Topic the lookup found when pressed", async () => {
    const { onExplain } = setup();
    await userEvent.click(card(5));
    await userEvent.click(screen.getByRole("button", { name: "Explain slide — starts at: Gamma" }));
    expect(onExplain).toHaveBeenCalledTimes(1);
    expect(onExplain).toHaveBeenCalledWith({ lesson: "l2", topic: "c", title: "Gamma" });
  });

  it("is in the zoomed view's top row for a page that is not the tutor's, closes the zoom and jumps when pressed", async () => {
    const { onExplain } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Enlarge slide 2" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Explain slide — starts at: Beta" })).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Explain slide — starts at: Beta" }));
    expect(onExplain).toHaveBeenCalledWith({ lesson: "l1", topic: "b", title: "Beta" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("has none in the zoomed view of the tutor's own Slide, and follows the page while browsing", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: "Enlarge slide 3" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByRole("button", { name: /Explain slide/ })).toBeNull();
    await userEvent.click(within(dialog).getByRole("button", { name: en.Session.Slides.previous }));
    expect(within(dialog).getByRole("button", { name: "Explain slide — starts at: Beta" })).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: en.Session.Slides.previous }));
    expect(within(dialog).getByRole("button", { name: "Explain slide — starts at: Alpha" })).toBeTruthy();
  });
});

describe("the slides column", () => {
  it("shows the quiet message with no source page, and the viewer on the page's file", async () => {
    const tree = (slide: { file: string; page: number } | null) => (
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <SlidesPane slide={slide} url={slide ? `/cdn/x/${slide.file}` : null} />
      </NextIntlClientProvider>
    );
    const view = render(tree(null));
    expect(screen.getByText(en.Session.Slides.none)).toBeTruthy();
    await act(async () => { view.rerender(tree({ file: "deck.pdf", page: 2 })); });
    expect(await screen.findByRole("button", { name: "Slide 2" })).toBeTruthy();
    expect(screen.queryByText(en.Session.Slides.none)).toBeNull();
  });
});
