import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { EXCLUDED_STATIC, PRIVATE_PREFIXES, SITEMAP_PATHS } from "./sitemap-paths";

/* الحارس: خريطة الموقع لا تتقادم بصمت.
   (١) كل مسار فيها له `page.tsx` تحت `src/app/[locale]/`.
   وليس مسارًا ديناميكيًّا (`[…]`) ولا تحت ما يمنعه `robots.ts`.
   (٢) كل صفحة في `MUST_BE_STATIC` (`scripts/check-static.mjs`) إمّا في الخريطة وإمّا في `EXCLUDED_STATIC` بسبب
   مكتوب؛ فمن أضاف صفحةً ثابتة اضطُرّ إلى القرار. */

const root = fileURLToPath(new URL("../../..", import.meta.url)).replace(/\/$/, "");
const localeDir = `${root}/src/app/[locale]`;

/* مسار الرابط لكل `page.tsx`: مجموعات المسارات `(اسم)` لا تظهر في الرابط، والمجلدات `_اسم` خاصة لا توجَّه. */
function pagePaths(dir: string, segments: string[] = []): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = `${dir}/${name}`;
    if (statSync(full).isDirectory()) {
      if (name.startsWith("_")) return [];
      const isGroup = name.startsWith("(") && name.endsWith(")");
      return pagePaths(full, isGroup ? segments : [...segments, name]);
    }
    return name === "page.tsx" ? [`/${segments.join("/")}`] : [];
  });
}

function mustBeStatic(): string[] {
  const source = readFileSync(`${root}/scripts/check-static.mjs`, "utf8");
  const body = /const MUST_BE_STATIC = \[([\s\S]*?)\];/.exec(source)?.[1];
  if (body === undefined) throw new Error("MUST_BE_STATIC not found in scripts/check-static.mjs");
  return [...body.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

describe("sitemap paths", () => {
  const pages = new Set(pagePaths(localeDir));

  it("finds the pages on disk", () => {
    expect(existsSync(localeDir)).toBe(true);
    expect(pages.has("/")).toBe(true);
  });

  it("has a page.tsx for every sitemap path", () => {
    expect([...SITEMAP_PATHS].filter((path) => !pages.has(path))).toEqual([]);
  });

  it("lists no dynamic route: a bracketed segment would be written to the sitemap as it is", () => {
    expect([...SITEMAP_PATHS].filter((path) => /[[\]]/.test(path))).toEqual([]);
  });

  it("lists nothing robots.txt disallows", () => {
    const paths: readonly string[] = SITEMAP_PATHS;
    expect(paths.filter((path) => PRIVATE_PREFIXES.some((prefix) => path.startsWith(prefix)))).toEqual([]);
  });

  it("has no duplicates and no overlap with the exclusions", () => {
    expect(new Set(SITEMAP_PATHS).size).toBe(SITEMAP_PATHS.length);
    expect(Object.keys(EXCLUDED_STATIC).filter((path) => (SITEMAP_PATHS as readonly string[]).includes(path))).toEqual([]);
  });

  it("classifies every MUST_BE_STATIC page as listed or excluded", () => {
    const known = new Set<string>([...SITEMAP_PATHS, ...Object.keys(EXCLUDED_STATIC)]);
    expect(mustBeStatic().filter((path) => !known.has(path))).toEqual([]);
  });

  it("only excludes pages that still exist in MUST_BE_STATIC", () => {
    const statics = new Set(mustBeStatic());
    expect(Object.keys(EXCLUDED_STATIC).filter((path) => !statics.has(path))).toEqual([]);
  });
});
