import { describe, expect, it } from "vitest";
import { stageVersionFrom } from "./stage-version";

describe("stageVersionFrom", () => {
  it("reads the release number from the vendored dependency", () => {
    expect(stageVersionFrom("file:vendor/becan-stage-0.9.0.tgz")).toBe("0.9.0");
    expect(stageVersionFrom("file:vendor/becan-stage-12.30.4.tgz")).toBe("12.30.4");
  });

  it("refuses anything else rather than guess a folder name", () => {
    expect(() => stageVersionFrom("^0.9.0")).toThrow(/bcn-stage version/);
    expect(() => stageVersionFrom("file:vendor/becan-player-0.9.0.tgz")).toThrow();
  });
});
