// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRecoverOnReturn } from "./use-recover-on-return";

function Probe({ cut, retry, hold }: { cut: boolean; retry: () => void; hold?: boolean }) {
  useRecoverOnReturn(cut, retry, hold);
  return null;
}

const fire = (type: string) => act(() => { window.dispatchEvent(new Event(type)); });
const visibility = (state: "visible" | "hidden") => act(() => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange"));
});

let online = true;
beforeEach(() => {
  online = true;
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("recovering when the network returns", () => {
  it("retries once when the browser comes online while the bar is up", () => {
    const retry = vi.fn();
    render(<Probe cut retry={retry} />);
    fire("online");
    expect(retry).toHaveBeenCalledOnce();
  });

  it("retries nothing when nothing is cut", () => {
    const retry = vi.fn();
    render(<Probe cut={false} retry={retry} />);
    fire("online");
    visibility("hidden");
    visibility("visible");
    expect(retry).not.toHaveBeenCalled();
  });

  it("retries once when the tab becomes visible again while cut", () => {
    const retry = vi.fn();
    render(<Probe cut retry={retry} />);
    visibility("hidden");
    expect(retry).not.toHaveBeenCalled();
    visibility("visible");
    expect(retry).toHaveBeenCalledOnce();
  });

  it("does not retry on becoming visible while the browser says it is offline, and leaves the online event to do it", () => {
    const retry = vi.fn();
    render(<Probe cut retry={retry} />);
    online = false;
    fire("offline");
    visibility("hidden");
    visibility("visible");
    expect(retry).not.toHaveBeenCalled();
    online = true;
    fire("online");
    expect(retry).toHaveBeenCalledOnce();
  });

  it("does not double a retry when both events arrive together, before the screen re-renders", () => {
    const retry = vi.fn();
    render(<Probe cut retry={retry} />);
    act(() => {
      window.dispatchEvent(new Event("online"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(retry).toHaveBeenCalledOnce();
  });

  it("does not retry while an earlier retry is in flight (the bar is gone)", () => {
    const retry = vi.fn();
    const view = render(<Probe cut retry={retry} />);
    fire("online");
    view.rerender(<Probe cut={false} retry={retry} />);
    visibility("hidden");
    visibility("visible");
    fire("online");
    expect(retry).toHaveBeenCalledOnce();
  });

  it("is not a loop: a failed automatic attempt leaves the bar to its button until a new offline and online", () => {
    const retry = vi.fn();
    const view = render(<Probe cut retry={retry} />);
    fire("online");
    view.rerender(<Probe cut={false} retry={retry} />);
    view.rerender(<Probe cut retry={retry} />);
    expect(retry).toHaveBeenCalledOnce();
    fire("online");
    expect(retry).toHaveBeenCalledOnce();

    fire("offline");
    fire("online");
    expect(retry).toHaveBeenCalledTimes(2);
  });

  it("tries again at the next return to the tab, once per return", () => {
    const retry = vi.fn();
    const view = render(<Probe cut retry={retry} />);
    visibility("hidden");
    visibility("visible");
    view.rerender(<Probe cut={false} retry={retry} />);
    view.rerender(<Probe cut retry={retry} />);
    visibility("hidden");
    visibility("visible");
    expect(retry).toHaveBeenCalledTimes(2);
  });

  it("calls the latest retry, and removes its listeners with the screen", () => {
    const first = vi.fn();
    const second = vi.fn();
    const view = render(<Probe cut retry={first} />);
    view.rerender(<Probe cut retry={second} />);
    fire("online");
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();

    view.unmount();
    fire("offline");
    fire("online");
    expect(second).toHaveBeenCalledOnce();
  });

  describe("while the student is in a Discussion (the retry would cut a live answer)", () => {
    it("does not retry on `online` or on the tab's return", () => {
      const retry = vi.fn();
      render(<Probe cut hold retry={retry} />);
      fire("online");
      visibility("hidden");
      visibility("visible");
      expect(retry).not.toHaveBeenCalled();
    });

    it("adds no delayed attempt when the Discussion ends while still cut", () => {
      const retry = vi.fn();
      const view = render(<Probe cut hold retry={retry} />);
      fire("online");
      view.rerender(<Probe cut hold={false} retry={retry} />);
      expect(retry).not.toHaveBeenCalled();
    });

    it("answers a return that comes after the Discussion ended, like any other", () => {
      const retry = vi.fn();
      const view = render(<Probe cut hold retry={retry} />);
      fire("online");
      view.rerender(<Probe cut hold={false} retry={retry} />);
      fire("offline");
      fire("online");
      expect(retry).toHaveBeenCalledOnce();
    });
  });
});
