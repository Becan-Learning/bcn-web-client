import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createOrderedDelivery } from "./ordered-delivery";

const later = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

describe("ordered delivery of room messages", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const settle = () => vi.advanceTimersByTimeAsync(0);

  it("delivers a message that is already read at once", async () => {
    const got: string[] = [];
    createOrderedDelivery()(Promise.resolve("a"), (v) => got.push(v));
    await settle();
    expect(got).toEqual(["a"]);
  });

  it("delivers in the order the streams opened, however the reads resolve", async () => {
    const got: string[] = [];
    const deliver = createOrderedDelivery();
    const [a, b, c] = [later<string>(), later<string>(), later<string>()];
    deliver(a.promise, (v) => got.push(v));
    deliver(b.promise, (v) => got.push(v));
    deliver(c.promise, (v) => got.push(v));
    c.resolve("c");
    b.resolve("b");
    await settle();
    expect(got).toEqual([]);
    a.resolve("a");
    await settle();
    expect(got).toEqual(["a", "b", "c"]);
  });

  it("skips a read that failed and goes on", async () => {
    const got: string[] = [];
    const errors: unknown[] = [];
    const deliver = createOrderedDelivery();
    const a = later<string>();
    deliver(a.promise, (v) => got.push(v), (e) => errors.push(e));
    deliver(Promise.resolve("b"), (v) => got.push(v));
    a.reject(new Error("closed"));
    await settle();
    expect(got).toEqual(["b"]);
    expect(errors).toHaveLength(1);
  });

  it("does not hold the messages after one that never completes for more than the wait", async () => {
    const got: string[] = [];
    const deliver = createOrderedDelivery(1_000);
    const a = later<string>();
    deliver(a.promise, (v) => got.push(v));
    deliver(Promise.resolve("b"), (v) => got.push(v));
    deliver(Promise.resolve("c"), (v) => got.push(v));
    await vi.advanceTimersByTimeAsync(999);
    expect(got).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(got).toEqual(["b", "c"]);
    /* a message that finally completes is still delivered, late */
    a.resolve("a");
    await settle();
    expect(got).toEqual(["b", "c", "a"]);
  });
});
