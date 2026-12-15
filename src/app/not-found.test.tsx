import { isValidElement, type ReactElement, type ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";

vi.mock("./fonts", () => ({ ibmPlexSansArabic: { variable: "" }, elMessiri: { variable: "" } }));
vi.mock("./[locale]/not-found", () => ({ default: () => null }));
vi.mock("@vercel/analytics/next", () => ({ Analytics: () => null }));
vi.mock("@vercel/speed-insights/next", () => ({ SpeedInsights: () => null }));
vi.mock("@/components/direction-provider", () => ({ DirectionProvider: () => null }));
vi.mock("@/styles/globals.css", () => ({}));

import NotFound from "./not-found";

function findProvider(node: ReactNode): ReactElement<Record<string, unknown>> | null {
  if (!isValidElement(node)) return null;
  if (node.type === NextIntlClientProvider) return node as ReactElement<Record<string, unknown>>;
  const children = (node.props as { children?: ReactNode }).children;
  for (const child of Array.isArray(children) ? children : [children]) {
    const found = findProvider(child);
    if (found) return found;
  }
  return null;
}

/* Next renders the 404 element inside every page's tree. The server next-intl provider reads
   from the request config (headers) every property left `undefined`, which makes every page
   in the app dynamic. This test guards against the four properties being removed. */
describe("root not-found provider", () => {
  const provider = findProvider(NotFound());

  it("renders a NextIntlClientProvider", () => {
    expect(provider).not.toBeNull();
  });

  it.each(["locale", "messages", "timeZone", "now", "formats"])("passes %s explicitly, so the request config (headers) is never read", (prop) => {
    expect(provider!.props[prop]).not.toBeUndefined();
    expect(provider!.props[prop]).not.toBeNull();
  });

  it("uses a fixed time zone and a non-build-time `now`", () => {
    expect(provider!.props.timeZone).toBe("UTC");
    expect(provider!.props.now).toEqual(new Date(0));
  });
});
