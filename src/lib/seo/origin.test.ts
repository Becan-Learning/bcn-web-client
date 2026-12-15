import { describe, expect, it } from "vitest";
import { originOf } from "./origin";

const of = (init: Record<string, string>) => originOf(new Headers(init));

describe("originOf", () => {
  it("uses the host header, always over https", () => {
    expect(of({ host: "becan.example" })).toBe("https://becan.example");
  });

  it("prefers x-forwarded-host over host", () => {
    expect(of({ host: "internal:3000", "x-forwarded-host": "becan.example" })).toBe("https://becan.example");
  });

  it("takes the first value of a comma list", () => {
    expect(of({ "x-forwarded-host": "a.example, b.example" })).toBe("https://a.example");
  });

  it("does not believe x-forwarded-proto: Next fills it with http behind a TLS proxy that sends none", () => {
    expect(of({ host: "becan.example", "x-forwarded-proto": "http" })).toBe("https://becan.example");
    expect(of({ host: "becan.example", "x-forwarded-proto": "javascript" })).toBe("https://becan.example");
  });

  it("uses http for the local host only, and keeps the port", () => {
    expect(of({ host: "localhost:3001" })).toBe("http://localhost:3001");
    expect(of({ host: "127.0.0.1:3001" })).toBe("http://127.0.0.1:3001");
    expect(of({ host: "localhost:3001", "x-forwarded-proto": "https" })).toBe("http://localhost:3001");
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
