// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useRetry } from "./use-retry";

const nav = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock("@/i18n/navigation", () => ({ useRouter: () => ({ refresh: () => nav.calls.push("refresh") }) }));

describe("useRetry", () => {
  it("asks the server for the page again, then clears the boundary, in one transition", () => {
    nav.calls.length = 0;
    const reset = vi.fn(() => { nav.calls.push("reset"); });
    const { result } = renderHook(() => useRetry(reset));
    act(() => result.current());
    expect(nav.calls).toEqual(["refresh", "reset"]);
  });

  /* `next dev` renders global-error through its overlay with `error` only: no `reset` arrives. */
  it("still asks the server again when no reset was passed", () => {
    nav.calls.length = 0;
    const { result } = renderHook(() => useRetry(undefined));
    expect(() => act(() => result.current())).not.toThrow();
    expect(nav.calls).toEqual(["refresh"]);
  });
});
