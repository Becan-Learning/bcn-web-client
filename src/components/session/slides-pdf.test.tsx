// @vitest-environment jsdom
import { useEffect, useState, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { SlidesPdf } from "./slides-pdf";
import { SlidesPane, STRIP_MIN, largeSlideIn, slidesPlace, slidesSheetOpen, type SlidesExplain, type SlidesPlace } from "./slides-pane";
import type { Arrangement } from "./use-session-layout";

/* The real slides feed, with react-pdf replaced at the module boundary: the file "loads" when the test decides, and a page is an element that says its number. jsdom has no layout, so the feed has a
   pretend one: every card is 100px along the list, and the list shows 300px of them. */

const pdf = vi.hoisted(() => ({ pages: 12, ready: true, mounted: 0 }));
vi.mock("react-pdf", () => ({
  pdfjs: { GlobalWorkerOptions: {} },
  Document: ({ onLoadSuccess, loading, children, className }: { onLoadSuccess: (doc: unknown) => void; loading: ReactNode; children: ReactNode; className?: string }) => {
    useEffect(() => {
      pdf.mounted += 1;
      if (pdf.ready) onLoadSuccess({ numPages: pdf.pages, getPage: async () => ({ getViewport: () => ({ width: 4, height: 3 }) }) });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return <div className={className}>{pdf.ready ? children : loading}</div>;
  },
  Page: ({ pageNumber }: { pageNumber: number }) => <span data-testid={`page-${pageNumber}`} />,
}));

const CARD = 100;
const SEEN = 300;
/** Where the pretend list is scrolled to, along it, and every scroll asked for */
let at = 0;
let asked: { by: number; behavior: ScrollBehavior | undefined }[] = [];
/** A strip runs along `left`, and in Arabic from right to left, so its positions are negative */
let axis: "top" | "left" | "left-rtl" = "top";
let size = { width: 400, height: 300 };
let resizers: (() => void)[] = [];
/** Which cards the browser says are near the view */
let near: (page: number) => boolean = () => true;
let reduced = false;

beforeEach(() => {
  pdf.ready = true;
  pdf.pages = 12;
  pdf.mounted = 0;
  at = 0;
  asked = [];
  axis = "top";
  size = { width: 400, height: 300 };
  resizers = [];
  near = () => true;
  reduced = false;
  vi.stubGlobal("ResizeObserver", class {
    constructor(private readonly cb: (entries: { contentRect: { width: number; height: number } }[]) => void) {}
    observe() {
      const tell = () => this.cb([{ contentRect: { ...size } }]);
      resizers.push(tell);
      tell();
    }
    disconnect() {}
  });
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private readonly cb: (entries: { target: Element; isIntersecting: boolean }[]) => void) {}
    observe(target: HTMLElement) {
      this.cb([{ target, isIntersecting: near(Number(target.dataset.page)) }]);
    }
    unobserve() {}
    disconnect() {}
  });
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduced && query.includes("reduced-motion"), addEventListener: () => {}, removeEventListener: () => {} }));
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const rect = (start: number, length: number) =>
      (axis === "top" ? { top: start, left: 0, height: length, width: 10 } : { top: 0, left: start, height: 10, width: length }) as DOMRect;
    if (this.tagName === "OL") return rect(0, SEEN);
    const page = (this as HTMLElement).dataset?.page;
    if (!page) return rect(0, 0);
    const start = (Number(page) - 1) * CARD;
    return axis === "left-rtl" ? rect(SEEN - CARD - start - at, CARD) : rect(start - at, CARD);
  });
  Element.prototype.scrollBy = vi.fn(((options: ScrollToOptions) => {
    const by = (axis === "top" ? options.top : options.left) ?? 0;
    asked.push({ by, behavior: options.behavior });
    at += by;
  }) as never);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Options = {
  place?: SlidesPlace;
  large?: "screen" | "sheet";
  locale?: "ar" | "en";
  explain?: SlidesExplain;
  pages?: readonly number[];
  live?: boolean;
  covered?: boolean;
  url?: string;
};

/** The same array every time, as the screen gives it: a new one is a new topic */
const NONE: readonly number[] = [];

function Feed({ now, ...options }: Options & { now: number | null }) {
  const { place = "rail", locale = "en", explain, pages = NONE, live = true, covered = false, url = "/deck.pdf" } = options;
  const [following, setFollowing] = useState(true);
  const [large, setLarge] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <NextIntlClientProvider locale={locale} messages={locale === "ar" ? ar : en} timeZone="UTC">
      <button data-session-pause>Pause</button>
      <SlidesPdf
        key={url}
        url={url}
        tutorPage={now}
        explain={explain}
        place={place}
        large={options.large ?? (place === "rail" ? "screen" : "sheet")}
        pages={pages}
        live={live}
        covered={covered}
        view={{ following, setFollowing, large, setLarge, open, setOpen }}
      />
    </NextIntlClientProvider>
  );
}

function mount(now: number | null, options: Options = {}) {
  const view = render(<Feed now={now} {...options} />);
  let last = { now, ...options };
  return {
    update: (next: Partial<Options & { now: number | null }>) => {
      last = { ...last, ...next };
      view.rerender(<Feed {...last} />);
    },
  };
}

const list = () => screen.getByRole("list", { name: en.Session.slides });
const card = (page: number) => document.querySelector<HTMLElement>(`li[data-page="${page}"]`)!;
const middle = () => Math.round((at + SEEN / 2 - CARD / 2) / CARD) + 1;
const followButton = () => screen.getByRole("button", { name: en.Session.Slides.following });
const isFollowing = () => followButton().getAttribute("aria-pressed") === "true";
const openCard = (page: number) => userEvent.click(within(card(page)).getByRole("button", { name: `Enlarge slide ${page}` }));
/** The student scrolls the feed: the wheel, then the scroll it makes */
const studentScrollsTo = (page: number) => {
  fireEvent.wheel(list());
  at = (page - 1) * CARD - SEEN / 2 + CARD / 2;
  fireEvent.scroll(list());
};

describe("the feed", () => {
  it("is every page of the file, in order, with its count and the topic's", () => {
    mount(3, { pages: [2, 3, 5] });
    expect(within(list()).getAllByRole("listitem").map((item) => item.dataset.page)).toEqual(Array.from({ length: 12 }, (_, i) => String(i + 1)));
    expect(screen.getByRole("heading", { name: en.Session.slides })).toBeTruthy();
    expect(screen.getByText("12 slides · 3 in this topic")).toBeTruthy();
  });

  it("marks the current slide, and the topic's other slides more quietly", () => {
    mount(3, { pages: [2, 3, 5] });
    expect([1, 2, 3, 4, 5].map((page) => card(page).dataset.mark)).toEqual(["other", "topic", "now", "other", "topic"]);
    expect(within(card(3)).getByText(en.Session.phase.live)).toBeTruthy();
    expect(within(card(2)).getByText(en.Session.Slides.ofTopic)).toBeTruthy();
    expect(document.querySelectorAll('[aria-current="true"]')).toHaveLength(1);
  });

  it("says Now instead of Explaining now in the strip, and in the rail while the explanation is paused", () => {
    const view = mount(3, { live: false });
    expect(within(card(3)).getByText(en.Session.Slides.now)).toBeTruthy();
    view.update({ live: true });
    expect(within(card(3)).queryByText(en.Session.Slides.now)).toBeNull();
    view.update({ place: "strip" });
    expect(within(card(3)).getByText(en.Session.Slides.now)).toBeTruthy();
  });

  it("draws only the pages near the view", () => {
    near = (page) => page >= 2 && page <= 4;
    mount(3);
    expect(screen.getAllByTestId(/^page-/).map((page) => page.dataset.testid)).toEqual(["page-2", "page-3", "page-4"]);
  });

  it("draws nothing while it is covered, and keeps the document and its place", () => {
    const view = mount(8);
    const place = at;
    const before = list();
    view.update({ covered: true });
    expect(screen.queryAllByTestId(/^page-/)).toHaveLength(0);
    view.update({ covered: false });
    expect(screen.getAllByTestId(/^page-/).length).toBeGreaterThan(0);
    expect(list()).toBe(before);
    expect(at).toBe(place);
    expect(pdf.mounted).toBe(1);
  });

  it("is one document and one list in every place, so a rotation does not load the file again", () => {
    const view = mount(3);
    const before = document.querySelector("ol");
    for (const place of ["strip", "bar", "button", "rail"] as const) {
      view.update({ place });
      expect(document.querySelector("ol")).toBe(before);
    }
    expect(pdf.mounted).toBe(1);
  });

  it("says it is loading until the file has loaded", () => {
    pdf.ready = false;
    mount(2);
    expect(screen.getByText(en.Session.loadingSlides)).toBeTruthy();
    expect(document.querySelector("ol")).toBeNull();
  });

  it("uses Latin digits in Arabic", () => {
    mount(2, { locale: "ar", pages: [2, 3] });
    expect(screen.getByRole("button", { name: "كبّر السلايد 2" })).toBeTruthy();
    expect(document.body.textContent).toContain("12 سلايدًا · 2 في هذا الموضوع");
    expect(document.body.textContent).not.toMatch(/[٠-٩]/);
  });
});

describe("Following", () => {
  it("starts on, at the current slide with no motion, and goes with the explanation", () => {
    const view = mount(6);
    expect(isFollowing()).toBe(true);
    expect(middle()).toBe(6);
    expect(asked.every(({ behavior }) => behavior === "auto")).toBe(true);
    view.update({ now: 9 });
    expect(middle()).toBe(9);
    expect(asked.at(-1)!.behavior).toBe("smooth");
  });

  it("stays on through the scroll events of its own scrolling and of a change of size", () => {
    const view = mount(6);
    view.update({ now: 9 });
    for (let i = 0; i < 5; i++) fireEvent.scroll(list());
    size = { width: 300, height: 300 };
    act(() => { for (const tell of resizers) tell(); });
    fireEvent.scroll(list());
    expect(isFollowing()).toBe(true);
    expect(middle()).toBe(9);
  });

  it.each([
    ["a wheel", () => fireEvent.wheel(list())],
    ["a finger", () => fireEvent.touchMove(list())],
    ["a key", () => fireEvent.keyDown(list(), { key: "PageDown" })],
    ["the scrollbar", () => fireEvent.pointerDown(list())],
  ])("turns off when the student scrolls with %s", (_name, gesture) => {
    mount(6);
    gesture();
    fireEvent.scroll(list());
    expect(isFollowing()).toBe(false);
  });

  it("stays on when a press opens a card and the list does not move", async () => {
    mount(6);
    fireEvent.pointerDown(within(card(6)).getAllByRole("button")[0]!);
    fireEvent.pointerUp(within(card(6)).getAllByRole("button")[0]!);
    fireEvent.scroll(list());
    expect(isFollowing()).toBe(true);
  });

  it("moves nothing once it is off: not on a new slide, not on a new topic, and a resize keeps the student's place", () => {
    const view = mount(6, { pages: [6] });
    studentScrollsTo(2);
    asked = [];
    view.update({ now: 9 });
    view.update({ now: 11, pages: [11, 12] });
    expect(asked).toEqual([]);
    size = { width: 300, height: 300 };
    act(() => { for (const tell of resizers) tell(); });
    expect(middle()).toBe(2);
    view.update({ place: "strip" });
    expect(middle()).toBe(2);
  });

  it("comes back on with its button, and returns to the current slide", async () => {
    const view = mount(6);
    studentScrollsTo(2);
    view.update({ now: 9 });
    await userEvent.click(followButton());
    expect(isFollowing()).toBe(true);
    expect(middle()).toBe(9);
    view.update({ now: 10 });
    expect(middle()).toBe(10);
  });

  it("stays on when its button is pressed again, and goes back to the current slide", async () => {
    mount(6);
    await userEvent.click(followButton());
    expect(isFollowing()).toBe(true);
    expect(middle()).toBe(6);
  });

  it("scrolls the strip in the direction of Arabic, where the positions are negative", () => {
    axis = "left-rtl";
    const view = mount(6, { place: "strip", locale: "ar" });
    expect(asked[0]!.by).toBeLessThan(0);
    const before = at;
    view.update({ now: 7 });
    expect(at).toBe(before - CARD);
  });

  it("does not animate when the student asked for less motion", () => {
    reduced = true;
    const view = mount(6);
    view.update({ now: 9 });
    expect(asked.every(({ behavior }) => behavior === "auto")).toBe(true);
  });
});

describe("Explain slide", () => {
  const taught: Record<number, { lesson: string; topic: string; title: string }> = {
    1: { lesson: "l1", topic: "a", title: "Alpha" },
    3: { lesson: "l1", topic: "b", title: "Beta" },
    5: { lesson: "l2", topic: "c", title: "Gamma" },
  };
  const setup = (options: Options = {}) => {
    const onExplain = vi.fn();
    const view = mount(3, { ...options, explain: { targetFor: (page) => taught[page] ?? null, onExplain } });
    return { onExplain, ...view };
  };
  const buttons = () => screen.queryAllByRole("button", { name: /^Explain slide/ }).map((button) => button.getAttribute("aria-label"));

  it("is only on the slides another topic teaches, names where it starts, and is not amber", () => {
    setup();
    expect(buttons()).toEqual(["Explain slide — starts at: Alpha", "Explain slide — starts at: Gamma"]);
    expect(document.body.innerHTML).not.toMatch(/pressable/);
  });

  it("jumps to the topic, keeps focus on the card, and turns Following on so the feed goes where it jumps", async () => {
    const { onExplain, update } = setup();
    studentScrollsTo(6);
    expect(isFollowing()).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Explain slide — starts at: Gamma" }));
    expect(onExplain).toHaveBeenCalledExactlyOnceWith({ lesson: "l2", topic: "c", title: "Gamma" });
    expect(document.activeElement).toBe(within(card(5)).getByRole("button", { name: "Enlarge slide 5" }));
    expect(isFollowing()).toBe(true);
    update({ now: 5 });
    expect(middle()).toBe(5);
  });

  it("is one word in the strip, with the same full name", () => {
    setup({ place: "strip" });
    const button = screen.getByRole("button", { name: "Explain slide — starts at: Alpha" });
    expect(button.textContent).toBe(en.Session.Slides.explainShort);
  });

  it("is in the large view of such a slide, closes it and jumps, and is not there for the current slide", async () => {
    const { onExplain } = setup();
    await openCard(3);
    let dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByRole("button", { name: /^Explain slide/ })).toBeNull();
    await userEvent.keyboard("{Escape}");
    await openCard(1);
    dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Explain slide — starts at: Alpha" }));
    expect(onExplain).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("a slide large over the whole screen", () => {
  it("steps with its buttons, stops at both ends, and leaves the feed and Following alone", async () => {
    mount(1);
    await openCard(1);
    const dialog = await screen.findByRole("dialog");
    const previous = within(dialog).getByRole("button", { name: en.Session.Slides.previous });
    expect(previous.getAttribute("aria-disabled")).toBe("true");
    asked = [];
    await userEvent.click(within(dialog).getByRole("button", { name: en.Session.Slides.next }));
    expect(within(dialog).getByTestId("page-2")).toBeTruthy();
    expect(within(dialog).getByText("2 of 12")).toBeTruthy();
    await userEvent.click(previous);
    expect(within(dialog).getByTestId("page-1")).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: en.Session.Slides.closeZoom }));
    expect(asked).toEqual([]);
    expect(isFollowing()).toBe(true);
  });

  it.each([
    ["en", "ArrowRight", "ArrowLeft"],
    ["ar", "ArrowLeft", "ArrowRight"],
  ] as const)("goes forward with %s's end-ward arrow", async (locale, forward, backward) => {
    mount(3, { locale });
    await userEvent.click(within(card(3)).getAllByRole("button")[0]!);
    const dialog = await screen.findByRole("dialog");
    await userEvent.keyboard(`{${forward}}`);
    expect(within(dialog).getByTestId("page-4")).toBeTruthy();
    await userEvent.keyboard(`{${backward}}`);
    expect(within(dialog).getByTestId("page-3")).toBeTruthy();
    await userEvent.keyboard("{End}");
    expect(within(dialog).getByTestId("page-12")).toBeTruthy();
    await userEvent.keyboard("{Home}");
    expect(within(dialog).getByTestId("page-1")).toBeTruthy();
  });

  it("gives focus to Ask or Pause when the slides go away under it", async () => {
    const view = render(<Feed now={3} />);
    await openCard(5);
    await screen.findByRole("dialog");
    view.rerender(<NextIntlClientProvider locale="en" messages={en} timeZone="UTC"><button data-session-pause>Pause</button></NextIntlClientProvider>);
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector("[data-session-pause]")));
  });
});

describe("the sheets of a phone", () => {
  const opener = () => document.querySelector<HTMLElement>('button[data-tool="slides"]')!;
  const sheet = () => document.querySelector<HTMLElement>('section[role="dialog"]')!;

  it("is a one-line bar with the current slide's picture, that says its number and the topic's count, and opens the feed in a sheet", async () => {
    const view = mount(3, { place: "bar", pages: [2, 3, 5] });
    expect(within(opener()).getByTestId("page-3")).toBeTruthy();
    view.update({ now: 5 });
    expect(within(opener()).getByTestId("page-5")).toBeTruthy();
    view.update({ now: 3 });
    expect(opener().textContent).toBe("Slides · Now slide 33 in this topic");
    expect(opener().getAttribute("aria-expanded")).toBe("false");
    /* Closed, it is out of focus and reading, and draws no page; but it is in the page, so it opens at the place it was left */
    expect(sheet().hasAttribute("inert")).toBe(true);
    expect(within(sheet()).queryAllByTestId(/^page-/)).toHaveLength(0);
    await userEvent.click(opener());
    expect(sheet().hasAttribute("inert")).toBe(false);
    expect(document.activeElement).toBe(sheet());
    expect(within(sheet()).getAllByTestId(/^page-/).length).toBeGreaterThan(0);
    await userEvent.click(within(sheet()).getByRole("button", { name: en.Session.Slides.close }));
    expect(sheet().hasAttribute("inert")).toBe(true);
    expect(document.activeElement).toBe(opener());
  });

  it("is a button with the current slide's picture beside the Stage of a phone on its side", async () => {
    mount(3, { place: "button", pages: [2, 3, 5] });
    expect(within(opener()).getByTestId("page-3")).toBeTruthy();
    expect(opener().textContent).toBe("Slides3 in this topic");
    await userEvent.click(opener());
    expect(opener().getAttribute("aria-expanded")).toBe("true");
    await userEvent.keyboard("{Escape}");
    expect(opener().getAttribute("aria-expanded")).toBe("false");
  });

  it("shows a slide large in the same sheet, with a way back to the feed", async () => {
    mount(3, { place: "bar" });
    await userEvent.click(opener());
    await openCard(5);
    const large = screen.getByRole("dialog", { name: "Slide 5 of 12" });
    expect(sheet().contains(large)).toBe(true);
    expect(document.activeElement).toBe(large);
    await userEvent.keyboard("{ArrowRight}");
    expect(within(screen.getByRole("dialog", { name: "Slide 6 of 12" })).getByTestId("page-6")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: en.Session.Slides.backToFeed }));
    expect(screen.queryByRole("dialog", { name: /of 12/ })).toBeNull();
    expect(opener().getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(within(card(6)).getByRole("button", { name: "Enlarge slide 6" }));
  });

  it("opens a slide of the strip in a sheet of its own, and gives focus back to its card", async () => {
    mount(3, { place: "strip" });
    expect(document.querySelector('button[data-tool="slides"]')).toBeNull();
    await openCard(5);
    const large = screen.getByRole("dialog", { name: "Slide 5 of 12" });
    expect(within(large).queryByRole("button", { name: en.Session.Slides.backToFeed })).toBeNull();
    await userEvent.click(within(large).getByRole("button", { name: en.Session.Slides.close }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(within(card(5)).getByRole("button", { name: "Enlarge slide 5" }));
  });

  it("closes when Explain is pressed in it, with Following on", async () => {
    const onExplain = vi.fn();
    mount(3, { place: "bar", explain: { targetFor: (page) => (page === 5 ? { lesson: "l", topic: "c", title: "Gamma" } : null), onExplain } });
    await userEvent.click(opener());
    await userEvent.click(screen.getByRole("button", { name: /^Explain slide/ }));
    expect(onExplain).toHaveBeenCalledOnce();
    expect(opener().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(opener());
  });
});

describe("where the slides are in each layout", () => {
  it.each([
    ["wide", 0, "rail", "screen"],
    ["wide", 100, "rail", "screen"],
    ["tablet", 232, "strip", "screen"],
    ["tablet", STRIP_MIN - 1, "bar", "sheet"],
    ["phone", 164, "strip", "sheet"],
    ["phone", STRIP_MIN, "strip", "sheet"],
    ["phone", STRIP_MIN - 1, "bar", "sheet"],
    /* Not measured yet */
    ["phone", 0, "strip", "sheet"],
    ["short-phone", 200, "bar", "sheet"],
    ["phone-landscape", 60, "button", "sheet"],
  ] as const)("in %s with %dpx of room is a %s, and a slide opens large in the %s", (arrangement, room, place, large) => {
    expect(slidesPlace(arrangement, room)).toBe(place);
    expect(largeSlideIn(arrangement as Arrangement, place)).toBe(large);
  });

  it("covers the page only when a sheet is open", () => {
    const closed = { open: false, large: null };
    expect(slidesSheetOpen("bar", "sheet", closed)).toBe(false);
    expect(slidesSheetOpen("bar", "sheet", { open: true, large: null })).toBe(true);
    expect(slidesSheetOpen("strip", "sheet", { open: false, large: 4 })).toBe(true);
    /* Over the whole screen: the dialog itself holds focus */
    expect(slidesSheetOpen("rail", "screen", { open: false, large: 4 })).toBe(false);
    /* Left open by the one-line bar, which is not there any more */
    expect(slidesSheetOpen("strip", "sheet", { open: true, large: null })).toBe(false);
  });
});

describe("the slides with no source", () => {
  it("say so, and show the viewer when the page arrives", async () => {
    const view = { following: true, setFollowing: () => {}, large: null, setLarge: () => {}, open: false, setOpen: () => {} };
    const tree = (slide: { file: string; page: number } | null) => (
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <SlidesPane slide={slide} url={slide ? `/cdn/x/${slide.file}` : null} place="rail" large="screen" pages={[]} live view={view} covered={false} />
      </NextIntlClientProvider>
    );
    const rendered = render(tree(null));
    expect(screen.getByText(en.Session.Slides.none)).toBeTruthy();
    await act(async () => { rendered.rerender(tree({ file: "deck.pdf", page: 2 })); });
    expect(await screen.findByRole("list", { name: en.Session.slides })).toBeTruthy();
    expect(screen.queryByText(en.Session.Slides.none)).toBeNull();
  });
});
