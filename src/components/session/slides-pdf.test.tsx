// @vitest-environment jsdom
import { useEffect, type ReactNode } from "react";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { SlidesPdf } from "./slides-pdf";
import { SlidesPane, slidesShape, type SlidesExplain, type SlidesShape } from "./slides-pane";

/* The real slides board, with react-pdf replaced at the module boundary: the file "loads" when the test decides, and a page is an element that says its number. */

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
  /* Every element is 600×800, except the thumbnail strip's size in `wide` (measured as 100px tall) so the large slide fits above it in the column */
  vi.stubGlobal("ResizeObserver", class {
    constructor(private readonly cb: (entries: { contentRect: { width: number; height: number } }[]) => void) {}
    observe(el: Element) {
      const strip = el.querySelector("h3") !== null && el.querySelector("figure") === null;
      this.cb([{ contentRect: { width: 600, height: strip ? 100 : 800 } }]);
    }
    disconnect() {}
  });
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  Element.prototype.scrollBy = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Options = {
  shape?: SlidesShape;
  locale?: "ar" | "en";
  explain?: SlidesExplain;
  /** The current topic's pages */
  pages?: readonly number[];
  onShowAll?: () => void;
};

function mount(tutorPage: number | null, { shape = "panel", locale = "en", explain, pages = [], onShowAll = () => {} }: Options = {}) {
  const tree = (page: number | null) => (
    <NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="UTC">
      <SlidesPdf url="/cdn/courses/c/ch_1/base/sources/deck.pdf" tutorPage={page} explain={explain} shape={shape} pages={pages} onShowAll={onShowAll} />
    </NextIntlClientProvider>
  );
  const view = render(tree(tutorPage));
  return { rerender: (page: number | null) => view.rerender(tree(page)) };
}

/* `wide`: the large slide in a `figure`, and its thumbnails in a list named by its heading */
const big = () => screen.getByRole("figure");
const bigPage = () => within(big()).getByTestId(/^page-/).getAttribute("data-testid");
const thumbs = (name: string) => within(screen.getByRole("list", { name }));
/* A thumbnail in the `wide` strip: clicking selects it */
const pick = (n: number) => thumbs(en.Session.Slides.inTopic).getByRole("button", { name: `Slide ${n}` });
/* A thumbnail in `strip`: clicking enlarges it */
const stripThumb = (n: number) => thumbs(en.Session.slides).getByRole("button", { name: `Enlarge slide ${n}` });
const explainButtons = (root: HTMLElement | Document = document) =>
  within(root as HTMLElement).queryAllByRole("button", { name: new RegExp(`^${en.Session.Slides.explain}`) });

describe("the wide slides pane", () => {
  it("shows the tutor's slide large, marked Now with its number and an Enlarge button in the row above it", () => {
    mount(3, { pages: [2, 3, 5] });
    expect(bigPage()).toBe("page-3");
    const caption = within(big()).getByText(en.Session.Slides.now).closest("figcaption")!;
    expect(caption.textContent).toContain(`Slide 3`);
    expect(within(caption).getByRole("button", { name: "Enlarge slide 3" })).toBeTruthy();
    expect(screen.getAllByText(en.Session.Slides.now)).toHaveLength(1);
  });

  it("lists the other slides of the topic as thumbnails under the large one", () => {
    mount(3, { pages: [2, 3, 5] });
    const list = thumbs(en.Session.Slides.inTopic);
    expect(list.getAllByRole("listitem")).toHaveLength(2);
    expect(pick(2)).toBeTruthy();
    expect(pick(5)).toBeTruthy();
    expect(screen.getByRole("heading", { name: en.Session.Slides.inTopic })).toBeTruthy();
  });

  it("lists the pages after the current one, headed Next slides, when the topic has none of its own", () => {
    mount(3);
    expect(screen.getByRole("heading", { name: en.Session.Slides.upNext })).toBeTruthy();
    const list = thumbs(en.Session.Slides.upNext);
    expect(list.getAllByRole("listitem")).toHaveLength(3);
    for (const n of [4, 5, 6]) expect(list.getByRole("button", { name: `Slide ${n}` })).toBeTruthy();
  });

  it("follows the tutor's page when it changes", () => {
    const view = mount(3, { pages: [2, 3, 5] });
    view.rerender(5);
    expect(bigPage()).toBe("page-5");
    expect(within(big()).getByText(en.Session.Slides.now)).toBeTruthy();
  });

  it("shows a thumbnail the student picks as the large slide without Now, and keeps the tutor's page in the strip", async () => {
    mount(3, { pages: [2, 3, 5] });
    await userEvent.click(pick(5));
    expect(bigPage()).toBe("page-5");
    expect(within(big()).queryByText(en.Session.Slides.now)).toBeNull();
    expect(within(big()).getByText("Slide 5")).toBeTruthy();
    /* The strip shows what is not the large one: the tutor's page (3) returns to it so the student can go back to it */
    expect(pick(3)).toBeTruthy();
    await userEvent.click(pick(3));
    expect(bigPage()).toBe("page-3");
    expect(within(big()).getByText(en.Session.Slides.now)).toBeTruthy();
  });

  it("holds the pick while the tutor stays on the same page, and lets it go when the page changes", async () => {
    const view = mount(3, { pages: [2, 3, 5, 6] });
    await userEvent.click(pick(2));
    view.rerender(3);
    expect(bigPage()).toBe("page-2");
    view.rerender(5);
    expect(bigPage()).toBe("page-5");
    expect(within(big()).getByText(en.Session.Slides.now)).toBeTruthy();
  });

  it("says it is loading until the file has loaded", () => {
    pdf.ready = false;
    mount(2);
    expect(screen.getByText(en.Session.loadingSlides)).toBeTruthy();
    expect(screen.queryByRole("figure")).toBeNull();
  });

  it("starts on page 1 with no Now when the tutor has no page", () => {
    mount(null);
    expect(bigPage()).toBe("page-1");
    expect(screen.queryByText(en.Session.Slides.now)).toBeNull();
  });

  it("uses Latin digits in Arabic", () => {
    mount(2, { locale: "ar" });
    expect(screen.getByRole("button", { name: "كبّر السلايد 2" })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/[٠-٩]/);
  });
});

describe("the strip slides pane", () => {
  it("puts the current slide first, marked current and Now, then the topic's slides", () => {
    mount(3, { shape: "strip", pages: [2, 3, 5] });
    const items = thumbs(en.Session.slides).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    const [first] = within(items[0]!).getAllByRole("button");
    expect(first!.getAttribute("aria-current")).toBe("true");
    expect(first!.getAttribute("aria-label")).toBe("Enlarge slide 3");
    expect(screen.getAllByRole("button").filter((b) => b.getAttribute("aria-current") === "true")).toEqual([first]);
    expect(screen.getByText(`${en.Session.Slides.now} · Slide 3`)).toBeTruthy();
  });

  it("says where the current slide sits among the topic's slides", () => {
    mount(5, { shape: "strip", pages: [2, 3, 5] });
    expect(screen.getByText("3 of 3 in this topic")).toBeTruthy();
  });

  it("follows the tutor's page when it changes", () => {
    const view = mount(3, { shape: "strip" });
    view.rerender(4);
    expect(screen.getByText(`${en.Session.Slides.now} · Slide 4`)).toBeTruthy();
    expect(screen.queryByText(`${en.Session.Slides.now} · Slide 3`)).toBeNull();
  });

  it("enlarges a thumbnail when it is tapped, and leaves the student on that slide when the zoom closes", async () => {
    mount(3, { shape: "strip" });
    await userEvent.click(stripThumb(5));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByTestId("page-5")).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: en.Session.Slides.closeZoom }));
    expect(screen.queryByRole("dialog")).toBeNull();
    /* The student's selection becomes the one shown first, with no "الآن" (Now) */
    const heading = screen.getAllByText("Slide 5").filter((el) => el.getAttribute("aria-hidden") !== "true");
    expect(heading).toHaveLength(1);
    expect(screen.queryByText(`${en.Session.Slides.now} · Slide 3`)).toBeNull();
  });
});

describe("the zoomed slide when the slides go away under it", () => {
  const tree = (withSlides: boolean) => (
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <button data-session-pause>Pause</button>
      {withSlides ? <SlidesPdf url="/cdn/courses/c/ch_1/base/sources/deck.pdf" tutorPage={3} shape="strip" pages={[]} onShowAll={() => {}} /> : null}
    </NextIntlClientProvider>
  );

  it("gives focus to Ask or Pause, not to the page, when the arrangement unmounts the slides with the zoom open (a phone rotated into the full board)", async () => {
    const view = render(tree(true));
    await userEvent.click(stripThumb(5));
    await screen.findByRole("dialog");
    view.rerender(tree(false));
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector("[data-session-pause]")));
  });

  it("leaves Radix's own return of focus alone when the zoom of the card is closed in place", async () => {
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <button data-session-pause>Pause</button>
        <SlidesPdf url="/cdn/courses/c/ch_1/base/sources/deck.pdf" tutorPage={3} shape="card" pages={[]} onShowAll={() => {}} />
      </NextIntlClientProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Enlarge slide 3" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: en.Session.Slides.closeZoom }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.activeElement).not.toBe(document.querySelector("[data-session-pause]"));
  });
});

describe("the card slides pane", () => {
  it("shows one small slide with the hint, and All slides asks for the pane back", async () => {
    const onShowAll = vi.fn();
    mount(3, { shape: "card", onShowAll });
    expect(screen.getByText(`${en.Session.Slides.now} · Slide 3`)).toBeTruthy();
    expect(screen.getByText(en.Session.Slides.compactHint)).toBeTruthy();
    expect(screen.getAllByTestId(/^page-/)).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: en.Session.Slides.showAll }));
    expect(onShowAll).toHaveBeenCalledOnce();
  });

  it("enlarges the slide when it is tapped", async () => {
    mount(3, { shape: "card" });
    await userEvent.click(screen.getByRole("button", { name: "Enlarge slide 3" }));
    expect(within(await screen.findByRole("dialog")).getByTestId("page-3")).toBeTruthy();
  });
});

describe("the enlarged view", () => {
  it("steps with the previous and next buttons, disabled at both ends", async () => {
    mount(1, { shape: "card" });
    await userEvent.click(screen.getByRole("button", { name: "Enlarge slide 1" }));
    const dialog = await screen.findByRole("dialog");
    const previous = within(dialog).getByRole("button", { name: en.Session.Slides.previous });
    const next = within(dialog).getByRole("button", { name: en.Session.Slides.next });
    expect(previous.getAttribute("aria-disabled")).toBe("true");
    await userEvent.click(next);
    expect(within(dialog).getByTestId("page-2")).toBeTruthy();
    expect(within(dialog).getByText("2 of 6")).toBeTruthy();
    await userEvent.click(previous);
    expect(within(dialog).getByTestId("page-1")).toBeTruthy();
  });

  it.each([
    ["en", "ArrowRight", "ArrowLeft"],
    ["ar", "ArrowLeft", "ArrowRight"],
  ] as const)("goes forward with %s's end-ward arrow", async (locale, forward, backward) => {
    mount(3, { shape: "card", locale });
    await userEvent.click(screen.getByRole("button", { name: locale === "ar" ? "كبّر السلايد 3" : "Enlarge slide 3" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.keyboard(`{${forward}}`);
    expect(within(dialog).getByTestId("page-4")).toBeTruthy();
    await userEvent.keyboard(`{${backward}}`);
    expect(within(dialog).getByTestId("page-3")).toBeTruthy();
    await userEvent.keyboard("{End}");
    expect(within(dialog).getByTestId("page-6")).toBeTruthy();
    await userEvent.keyboard("{Home}");
    expect(within(dialog).getByTestId("page-1")).toBeTruthy();
  });
});

describe("Explain slide", () => {
  /* pages 1, 2 and 5 are taught (by Topics of different titles); 3 and 4 are not, or only by the playing Topic */
  const taught: Record<number, { lesson: string; topic: string; title: string }> = {
    1: { lesson: "l1", topic: "a", title: "Alpha" },
    2: { lesson: "l1", topic: "b", title: "Beta" },
    5: { lesson: "l2", topic: "c", title: "Gamma" },
  };
  const setup = (options: Options = {}) => {
    const onExplain = vi.fn();
    const targetFor = vi.fn((page: number) => taught[page] ?? null);
    const view = mount(3, { pages: [1, 2, 3, 4, 5], ...options, explain: { targetFor, onExplain } });
    return { onExplain, targetFor, ...view };
  };

  it("is on the thumbnails whose page a Topic teaches, and never on the tutor's own slide", () => {
    setup();
    expect(explainButtons(big())).toHaveLength(0);
    const names = explainButtons(thumbs(en.Session.Slides.inTopic).getAllByRole("listitem")[0]!.parentElement!).map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(["Explain slide — starts at: Alpha", "Explain slide — starts at: Beta", "Explain slide — starts at: Gamma"]);
  });

  it("says Explain slide, names the Topic it starts at in its accessible name and tooltip, and is not amber", () => {
    setup();
    const button = screen.getByRole("button", { name: "Explain slide — starts at: Beta" });
    expect(button.textContent).toBe("Explain slide");
    expect(button.getAttribute("title")).toBe("Explain slide — starts at: Beta");
    expect(button.innerHTML).not.toMatch(/amber/);
    expect(button.innerHTML).toContain("bg-ink");
  });

  it("is hidden for a page no Topic teaches (the lookup says null), and when the pane is given no way to explain", () => {
    const { targetFor } = setup();
    expect(targetFor).toHaveBeenCalledWith(4);
    expect(screen.getAllByRole("button", { name: /Explain slide/ })).toHaveLength(3);
    cleanup();
    mount(3, { pages: [1, 2, 3, 4, 5] });
    expect(screen.queryAllByRole("button", { name: /Explain slide/ })).toHaveLength(0);
  });

  it("jumps to the Topic the lookup found when pressed, keeping the focus on the card", async () => {
    const { onExplain } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Explain slide — starts at: Gamma" }));
    expect(onExplain).toHaveBeenCalledTimes(1);
    expect(onExplain).toHaveBeenCalledWith({ lesson: "l2", topic: "c", title: "Gamma" });
    expect(document.activeElement).toBe(pick(5));
  });

  it("moves to the large slide's row when the student picks a thumbnail", async () => {
    setup();
    await userEvent.click(pick(2));
    const inRow = explainButtons(big());
    expect(inRow.map((b) => b.getAttribute("aria-label"))).toEqual(["Explain slide — starts at: Beta"]);
    expect(inRow[0]!.closest("figcaption")).not.toBeNull();
    /* And what remains in the strip does not repeat the large one */
    expect(screen.queryAllByRole("button", { name: "Explain slide — starts at: Beta" })).toHaveLength(1);
  });

  it("is on a strip thumbnail the tutor is not on, and appears on the current one once the student has picked it", async () => {
    const { onExplain } = setup({ shape: "strip" });
    const items = thumbs(en.Session.slides).getAllByRole("listitem");
    expect(explainButtons(items[0]!)).toHaveLength(0);
    await userEvent.click(within(thumbs(en.Session.slides).getAllByRole("listitem")[2]!).getByRole("button", { name: /^Explain slide/ }));
    expect(onExplain).toHaveBeenCalledOnce();
  });

  it("is in the zoomed view's top row for a page that is not the tutor's, closes the zoom and jumps when pressed", async () => {
    const { onExplain } = setup({ shape: "strip" });
    await userEvent.click(stripThumb(2));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Explain slide — starts at: Beta" }));
    expect(onExplain).toHaveBeenCalledWith({ lesson: "l1", topic: "b", title: "Beta" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("has none in the zoomed view of the tutor's own slide, and follows the page while browsing", async () => {
    setup({ shape: "strip" });
    /* In `strip` the card's header and its first thumbnail both enlarge the current slide */
    await userEvent.click(screen.getAllByRole("button", { name: "Enlarge slide 3" })[0]!);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByRole("button", { name: /Explain slide/ })).toBeNull();
    await userEvent.click(within(dialog).getByRole("button", { name: en.Session.Slides.previous }));
    expect(within(dialog).getByRole("button", { name: "Explain slide — starts at: Beta" })).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: en.Session.Slides.previous }));
    expect(within(dialog).getByRole("button", { name: "Explain slide — starts at: Alpha" })).toBeTruthy();
  });

  it("speaks Arabic with the Topic title in the Explanation language", () => {
    mount(3, {
      locale: "ar",
      pages: [1, 3],
      explain: { targetFor: (page) => (page === 1 ? { lesson: "l1", topic: "a", title: "الألف" } : null), onExplain: vi.fn() },
    });
    const button = screen.getByRole("button", { name: "اشرح السلايد — يبدأ من: الألف" });
    expect(button.textContent).toBe("اشرح السلايد");
  });
});

describe("the slides column", () => {
  it("shows the quiet message with no source page, and the viewer on the page's file", async () => {
    const tree = (slide: { file: string; page: number } | null) => (
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <SlidesPane slide={slide} url={slide ? `/cdn/x/${slide.file}` : null} shape="panel" pages={[]} onHide={() => {}} onShowAll={() => {}} />
      </NextIntlClientProvider>
    );
    const view = render(tree(null));
    expect(screen.getByText(en.Session.Slides.none)).toBeTruthy();
    await act(async () => { view.rerender(tree({ file: "deck.pdf", page: 2 })); });
    expect(await screen.findByRole("figure")).toBeTruthy();
    expect(screen.queryByText(en.Session.Slides.none)).toBeNull();
  });

  it("on a wide screen has a header with the topic's slide count and a button that hides the pane", async () => {
    const onHide = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <SlidesPane slide={null} url={null} shape="panel" pages={[2, 3]} onHide={onHide} onShowAll={() => {}} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("heading", { name: en.Session.slides })).toBeTruthy();
    expect(screen.getByText(/2 slides for this topic/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: en.Session.Slides.hide }));
    expect(onHide).toHaveBeenCalledOnce();
  });

  it("on a compact screen has no header or hide button, only the strip", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <SlidesPane slide={null} url={null} shape="strip" pages={[]} onHide={() => {}} onShowAll={() => {}} />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByRole("heading", { name: en.Session.slides })).toBeNull();
    expect(screen.queryByRole("button", { name: en.Session.Slides.hide })).toBeNull();
  });
});

describe("slidesShape: the pane's shape in each arrangement", () => {
  it("is the strip card on a compact screen, the panel on a wide one, and the small card there when the chat opens over it", () => {
    expect(slidesShape("compact", false)).toBe("strip");
    expect(slidesShape("compact", true)).toBe("strip");
    expect(slidesShape("wide", false)).toBe("panel");
    expect(slidesShape("wide", true)).toBe("card");
  });
});
