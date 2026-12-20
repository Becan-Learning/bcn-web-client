// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname }));
vi.mock("@vercel/analytics/next", () => ({ Analytics: () => <i data-testid="analytics" /> }));
vi.mock("@vercel/speed-insights/next", () => ({ SpeedInsights: () => <i data-testid="speed-insights" /> }));
import { SiteAnalytics } from "./site-analytics";

afterEach(cleanup);

describe("SiteAnalytics", () => {
  it.each(["/", "/plans", "/c/cs101", "/session/cs101/1"])("loads both scripts on %s", (path) => {
    mocks.pathname = path;
    render(<SiteAnalytics />);
    expect(screen.getByTestId("analytics")).toBeTruthy();
    expect(screen.getByTestId("speed-insights")).toBeTruthy();
  });

  it.each(["/checkout", "/checkout/result", "/en/checkout", "/en/checkout/result"])("loads neither on %s", (path) => {
    mocks.pathname = path;
    render(<SiteAnalytics />);
    expect(screen.queryByTestId("analytics")).toBeNull();
    expect(screen.queryByTestId("speed-insights")).toBeNull();
  });
});
