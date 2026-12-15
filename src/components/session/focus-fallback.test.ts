// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { AFTER_PANEL, AFTER_TRANSIENT, focusAskOrPause, focusFirst } from "./focus-fallback";

/* Where focus goes when what held it disappears: the first existing element of a list, in its order, and the two intended orders. */

afterEach(() => {
  document.body.innerHTML = "";
});

const bar = (html: string) => {
  document.body.innerHTML = html;
  return document.body.firstElementChild as HTMLElement;
};
const focused = () => (document.activeElement as HTMLElement | null)?.dataset.name;

describe("focusFirst", () => {
  it("focuses the first selector that matches, in the list's order not the page's", () => {
    bar('<div><button data-name="slides" data-tool="slides"></button><button data-name="pause" data-session-pause></button></div>');
    expect(focusFirst(AFTER_TRANSIENT)).toBe(true);
    expect(focused()).toBe("pause");
  });

  it("skips a disabled Ask, and says when nothing matched", () => {
    bar('<div><button data-name="ask" data-tool="ask" disabled></button></div>');
    expect(focusFirst(AFTER_PANEL)).toBe(false);
    expect(document.activeElement).toBe(document.body);
  });

  it("looks only inside its root, and does nothing without one", () => {
    document.body.innerHTML = '<div id="a"><button data-name="outside" data-session-pause></button></div><div id="b"><button data-name="inside" data-tool="slides"></button></div>';
    focusFirst(AFTER_TRANSIENT, document.getElementById("b"));
    expect(focused()).toBe("inside");
    expect(focusFirst(AFTER_TRANSIENT, null)).toBe(false);
  });
});

describe("the two orders", () => {
  const all = '<div><button data-name="pause" data-session-pause></button><button data-name="ask" data-tool="ask"></button><button data-name="slides" data-tool="slides"></button></div>';

  it("goes back to Ask first after a panel closes (Ask is the panel's door), then Pause", () => {
    bar(all);
    focusAskOrPause();
    expect(focused()).toBe("ask");
    bar('<div><button data-name="pause" data-session-pause></button><button data-name="ask" data-tool="ask" disabled></button></div>');
    focusAskOrPause();
    expect(focused()).toBe("pause");
  });

  it("goes to the steady button nearest in the bar after a transient one goes: Pause, then Ask, then Slides", () => {
    bar(all);
    focusFirst(AFTER_TRANSIENT);
    expect(focused()).toBe("pause");
    bar('<div><button data-name="ask" data-tool="ask" disabled></button><button data-name="slides" data-tool="slides"></button></div>');
    focusFirst(AFTER_TRANSIENT);
    expect(focused()).toBe("slides");
  });
});
