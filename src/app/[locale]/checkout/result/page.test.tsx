import { renderToStaticMarkup } from "react-dom/server";
import { createTranslator } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import ar from "../../../../../messages/ar.json";
import en from "../../../../../messages/en.json";

const mocks = vi.hoisted(() => ({ locale: "ar" as "ar" | "en" }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));
vi.mock("next-intl/server", () => ({
  setRequestLocale: (locale: "ar" | "en") => { mocks.locale = locale; },
  getTranslations: async (options: string | { locale: "ar" | "en"; namespace: string }) => {
    const locale = typeof options === "string" ? mocks.locale : options.locale;
    const namespace = typeof options === "string" ? options : options.namespace;
    return createTranslator({ locale, messages: locale === "ar" ? ar : en, namespace } as never);
  },
}));
vi.mock("@/components/becan/kit", () => ({
  PageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Section: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
  SiteHeader: () => null,
}));
vi.mock("./result-view", () => ({ ResultView: ({ paymentId }: { paymentId: string | null }) => <p data-payment={String(paymentId)} /> }));
import CheckoutResultPage, { generateMetadata } from "./page";

const ID = "6f1c2b0e-3a4d-4c55-9a8e-0b1c2d3e4f50";
const props = (locale: string, search: Record<string, string | string[]>) => ({ params: Promise.resolve({ locale }), searchParams: Promise.resolve(search) }) as never;
const paymentOf = async (search: Record<string, string | string[]>) => renderToStaticMarkup(await CheckoutResultPage(props("ar", search))).match(/data-payment="([^"]*)"/)![1];

describe("the result page", () => {
  it("hands the view the Payment id from the URL", async () => {
    expect(await paymentOf({ payment: ID })).toBe(ID);
  });

  it("ignores everything Moyasar adds to the URL: the id, the status and the message", async () => {
    expect(await paymentOf({ payment: ID, id: "moyasar-id", status: "paid", message: "APPROVED" })).toBe(ID);
    expect(await paymentOf({ id: "moyasar-id", status: "paid", message: "APPROVED" })).toBe("null");
  });

  it.each([["nothing", {}], ["text that is not an id", { payment: "abc" }], ["a Moyasar id in its place", { payment: "paid" }]])("hands the view null for %s", async (_name, search) => {
    expect(await paymentOf(search)).toBe("null");
  });

  it("reads the first of repeated parameters", async () => {
    expect(await paymentOf({ payment: [ID, "x"] })).toBe(ID);
  });

  it("returns not found for an unknown language and is not indexed", async () => {
    await expect(CheckoutResultPage(props("fr", {}))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(await generateMetadata({ params: Promise.resolve({ locale: "en" }) } as never)).toEqual({ title: en.Checkout.result.metadataTitle, robots: { index: false } });
  });
});
