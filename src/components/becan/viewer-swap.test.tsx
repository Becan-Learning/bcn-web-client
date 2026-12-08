import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ViewerSwap } from "./viewer-swap";

const mocks = vi.hoisted(() => ({ account: vi.fn() }));
vi.mock("@/lib/auth/client", () => ({ useAccount: () => mocks.account() }));

const swap = <ViewerSwap guest={<b>guest</b>} student={<b>student</b>} />;

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ViewerSwap", () => {
  it("renders the guest version while the session is still loading, so the static HTML is what a visitor sees", () => {
    mocks.account.mockReturnValue({ account: null, isPending: true });
    expect(renderToStaticMarkup(swap)).toBe('<b>guest</b>');
  });

  it("keeps the guest version when there is no session", () => {
    mocks.account.mockReturnValue({ account: null, isPending: false });
    expect(renderToStaticMarkup(swap)).toBe('<b>guest</b>');
  });

  it("renders the student version once an account is known", () => {
    mocks.account.mockReturnValue({ account: { id: "u1" }, isPending: false });
    expect(renderToStaticMarkup(swap)).toBe('<b>student</b>');
  });
});
