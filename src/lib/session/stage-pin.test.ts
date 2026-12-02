import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STAGE_H, STAGE_W } from "@becan/stage";

const root = process.cwd();
const json = (path: string) => JSON.parse(readFileSync(join(root, path), "utf8")) as Record<string, unknown> & { dependencies: Record<string, string>; version: string };

/* التثبيت على إصدار bcn-stage واحد (ADR 0014): الحزمتان في `vendor/` و`package.json` والمثبَّت في `node_modules` وخطوط
   `public/stage-fonts/` كلها من الإصدار نفسه. 0.7.0 هو صيغة المحتوى 1 والمسرح الرأسي 600 × 900 (ADR 0015) */
describe("the pinned bcn-stage release", () => {
  const pinned = "0.7.0";

  it("is 0.7.0 in package.json, vendor/ and node_modules", () => {
    const { dependencies } = json("package.json");
    expect(dependencies["@becan/stage"]).toBe(`file:vendor/becan-stage-${pinned}.tgz`);
    expect(dependencies["@becan/player"]).toBe(`file:vendor/becan-player-${pinned}.tgz`);
    expect(readdirSync(join(root, "vendor")).filter((f) => f.endsWith(".tgz")).sort()).toEqual([`becan-player-${pinned}.tgz`, `becan-stage-${pinned}.tgz`]);
    expect(json("node_modules/@becan/stage/package.json").version).toBe(pinned);
    expect(json("node_modules/@becan/player/package.json").version).toBe(pinned);
  });

  it("serves the fonts of that release", () => {
    const shipped = readdirSync(join(root, "node_modules/@becan/stage/dist/fonts"));
    expect(shipped.length).toBeGreaterThan(0);
    for (const font of shipped) {
      const served = join(root, "public/stage-fonts", font);
      expect(existsSync(served), font).toBe(true);
      expect(readFileSync(served).equals(readFileSync(join(root, "node_modules/@becan/stage/dist/fonts", font))), font).toBe(true);
    }
  });

  it("draws a portrait 600 × 900 Stage, the ratio of the Session screen's Stage box", () => {
    expect([STAGE_W, STAGE_H]).toEqual([600, 900]);
  });
});
