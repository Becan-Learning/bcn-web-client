import { describe, expect, it } from "vitest";
import { originOf } from "./origin";

const of = (init: Record<string, string>) => originOf(new Headers(init));

describe("originOf", () => {
  it("uses the host header and defaults to https", () => {
    expect(of({ host: "becan.example" })).toBe("https://becan.example");
  });

  it("prefers x-forwarded-host and x-forwarded-proto", () => {
    expect(of({ host: "internal:3000", "x-forwarded-host": "becan.example", "x-forwarded-proto": "http" })).toBe(
      "http://becan.example",
    );
  });

  it("takes the first value of a comma list", () => {
    expect(of({ "x-forwarded-host": "a.example, b.example", "x-forwarded-proto": "https, http" })).toBe(
      "https://a.example",
    );
  });

  it("defaults localhost to http and keeps the port", () => {
    expect(of({ host: "localhost:3001" })).toBe("http://localhost:3001");
    expect(of({ host: "127.0.0.1:3001" })).toBe("http://127.0.0.1:3001");
    expect(of({ host: "localhost:3001", "x-forwarded-proto": "https" })).toBe("https://localhost:3001");
  });

  it("ignores an unknown protocol", () => {
    expect(of({ host: "becan.example", "x-forwarded-proto": "javascript" })).toBe("https://becan.example");
  });

  it("lowercases the host", () => {
    expect(of({ host: "Becan.Example" })).toBe("https://becan.example");
  });

  it("falls back to host when the forwarded host is malformed", () => {
    for (const bad of ["evil.example/path?x", "a<b>.example", "evil.example#x", "a b.example", "-a.example", "a..example", "a.example:99999x", ""]) {
      expect(of({ host: "becan.example", "x-forwarded-host": bad })).toBe("https://becan.example");
    }
  });

  it("returns null when no host is usable", () => {
    expect(of({})).toBeNull();
    expect(of({ host: "evil.example/path" })).toBeNull();
    expect(of({ host: "<script>", "x-forwarded-host": "evil.example/path?x" })).toBeNull();
  });
});
