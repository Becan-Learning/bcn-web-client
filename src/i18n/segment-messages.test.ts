import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { createWalker, type Host } from "./message-readers.test-helper";
import { namespacesOf, pickMessages, SEGMENT_NAMESPACES, type Scope } from "./segments";

/* الحارس: كل ما يقرؤه مكوّن عميل من `messages/` يصل المتصفّح، ولا يصل غيره.

   المزوّد يشحن للمتصفّح ما أُعلن في `segments.ts` لكل مقطع. فإن قرأ مكوّن عميل فضاء أسماء لم يُعلَن على مساره
   عرض المفتاح الخام أو رمى؛ وإن بقي فضاء مُعلَن لا يقرؤه أحد صار وزنًا في كل صفحة. الاختبار يمشي من كل ملف مسار
   على الاستيرادات (انظر `message-readers.test-helper.ts` للقواعد) ويقارن ما يجده بالإعلان في الاتجاهين. */

const srcRoot = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const appRoot = `${srcRoot}/app`;
const messagesRoot = srcRoot.replace(/\/src$/, "/messages");

const diskHost: Host = {
  read: (f) => (existsSync(f) && statSync(f).isFile() ? readFileSync(f, "utf8") : null),
  srcRoot,
  messagesRoot,
  namespaces: new Set(Object.keys(ar)),
};

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = `${dir}/${name}`;
    return statSync(p).isDirectory() ? listFiles(p) : [p];
  });
}

const ROUTE_FILE = /\/(page|layout|template|default|loading|error|not-found|global-error)\.tsx$/;
const routeFiles = listFiles(appRoot)
  .filter((f) => ROUTE_FILE.test(f) && !f.includes("/api/"))
  .sort();
const rel = (f: string) => f.slice(appRoot.length + 1);

/* ملفّان يرسمان مزوّدهما بأنفسهما خارج `[locale]/layout.tsx`: شاشة الـ404 الجذرية (تأخذ مقطع `[locale]`
   لأنها ترسم `[locale]/not-found.tsx` نفسه) و`global-error` (يحمّل `Error` وحده عند العطل). */
const OWN_PROVIDER: Record<string, readonly string[]> = {
  "not-found.tsx": namespacesOf("[locale]"),
  "global-error.tsx": ["Error"],
};

/** المقطع الذي يغطّي الملف: أقرب مقطع مُعلَن فوق مجلّده. تخطيط المقطع نفسه لا يقع تحت مزوّده (هو الذي يرسمه). */
function scopeOf(file: string): Scope | null {
  const parts = rel(file).split("/").slice(0, -1);
  if (file.endsWith("/layout.tsx")) parts.pop();
  for (let i = parts.length; i > 0; i--) {
    const key = parts.slice(0, i).join("/");
    if (key in SEGMENT_NAMESPACES) return key as Scope;
  }
  return null;
}

const walker = createWalker(diskHost);
const analyses = new Map(routeFiles.map((f) => [f, walker.analyse(f)]));
const needsOf = (f: string) => [...analyses.get(f)!.needs.keys()];
const parentScope = (scope: Scope): Scope | null => {
  const parts = scope.split("/");
  for (let i = parts.length - 1; i > 0; i--) {
    const key = parts.slice(0, i).join("/");
    if (key in SEGMENT_NAMESPACES) return key as Scope;
  }
  return null;
};

function describeReaders(file: string, namespaces: string[]) {
  const needs = analyses.get(file)!.needs;
  return namespaces.map((ns) => `${ns} ← ${[...needs.get(ns)!].join(", ")}`).join("\n    ");
}

describe("what the walker can resolve", () => {
  it("finds the route files", () => {
    expect(routeFiles.length).toBeGreaterThan(40);
    expect(routeFiles.map(rel)).toEqual(expect.arrayContaining(["[locale]/layout.tsx", "[locale]/error.tsx", "global-error.tsx", "not-found.tsx"]));
  });

  it("resolves every message read in a client component statically (no skipped file)", () => {
    const problems = [...analyses.entries()].flatMap(([f, a]) => a.problems.map((p) => `${p.file}:${p.line} — ${p.message}  (من ${rel(f)})`));
    expect([...new Set(problems)]).toEqual([]);
  });
});

describe("what each route ships to the browser", () => {
  const covered = routeFiles.filter((f) => !(rel(f) in OWN_PROVIDER) && rel(f) !== "layout.tsx" && rel(f) !== "global-error.tsx");

  it.each(covered.map((f) => [rel(f), f]))("%s: every namespace a client component can read on it is declared", (_name, file) => {
    const scope = scopeOf(file);
    const provided = new Set<string>(scope ? namespacesOf(scope) : []);
    const missing = needsOf(file).filter((ns) => !provided.has(ns));
    expect(missing, `\n    ${describeReaders(file, missing)}\n    المقطع: ${scope ?? "(لا مقطع: المزوّد الجذري بلا رسائل)"} — أعلن الفضاء في src/i18n/segments.ts`).toEqual([]);
  });

  it.each(Object.entries(OWN_PROVIDER))("%s (own provider) ships exactly what its client components read", (name, shipped) => {
    const file = `${appRoot}/${name}`;
    const missing = needsOf(file).filter((ns) => !shipped.includes(ns));
    expect(missing, `\n    ${describeReaders(file, missing)}`).toEqual([]);
  });

  it("the root not-found screen picks the [locale] scope it renders", () => {
    expect(readFileSync(`${appRoot}/not-found.tsx`, "utf8")).toMatch(/pickMessages\(\s*\w+,\s*"\[locale\]"\s*\)/);
  });

  it("the root layout picks the [locale] scope and passes locale + messages explicitly", () => {
    const text = readFileSync(`${appRoot}/[locale]/layout.tsx`, "utf8");
    expect(text).toMatch(/pickMessages\(await getMessages\(\{ locale \}\), "\[locale\]"\)/);
    expect(text).toMatch(/<NextIntlClientProvider locale=\{locale\} messages=\{messages\}>/);
  });
});

describe("what each declared scope ships", () => {
  const scopes = Object.keys(SEGMENT_NAMESPACES) as Scope[];

  it.each(scopes)("%s declares exactly what its routes read beyond its parent (nothing unused, nothing missing)", (scope) => {
    const parent = parentScope(scope);
    const inherited = new Set<string>(parent ? namespacesOf(parent) : []);
    const files = routeFiles.filter((f) => scopeOf(f) === scope);
    const needed = new Set(files.flatMap(needsOf).filter((ns) => !inherited.has(ns)));
    const own = new Set<string>(SEGMENT_NAMESPACES[scope]);
    const unused = [...own].filter((ns) => !needed.has(ns)).sort();
    const missing = [...needed].filter((ns) => !own.has(ns)).sort();
    expect({ unused, missing }, "unused: مُعلَن ولا يقرؤه عميل على هذا المقطع (أو يوفّره أبوه). missing: يقرؤه عميل ولم يُعلَن.").toEqual({ unused: [], missing: [] });
  });

  it.each(scopes.filter((s) => s !== "[locale]"))("%s has a layout.tsx that renders SegmentMessages for exactly that scope", (scope) => {
    const file = `${appRoot}/${scope}/layout.tsx`;
    expect(existsSync(file), `لا layout.tsx في ${scope}`).toBe(true);
    const found = [...readFileSync(file, "utf8").matchAll(/<SegmentMessages\s+scope="([^"]+)"/g)].map((m) => m[1]);
    expect(found).toEqual([scope]);
  });

  it("no layout renders SegmentMessages for an undeclared scope or from a different folder", () => {
    for (const f of routeFiles.filter((x) => x.endsWith("/layout.tsx"))) {
      const found = [...readFileSync(f, "utf8").matchAll(/<SegmentMessages\s+scope="([^"]+)"/g)].map((m) => m[1]);
      const dir = rel(f).replace(/\/layout\.tsx$/, "");
      expect(found, rel(f)).toEqual(dir in SEGMENT_NAMESPACES && dir !== "[locale]" ? [dir] : []);
    }
  });

  it("declares namespaces that exist in both languages, once per scope chain", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(ar).sort());
    for (const scope of scopes) {
      const own: readonly string[] = SEGMENT_NAMESPACES[scope];
      expect(own.every((ns) => ns in ar), scope).toBe(true);
      expect(new Set(own).size, `${scope} يكرّر فضاءً`).toBe(own.length);
      const parent = parentScope(scope);
      const dup = parent ? own.filter((ns) => namespacesOf(parent).includes(ns as never)) : [];
      expect(dup, `${scope} يعيد فضاءً يحمله أبوه`).toEqual([]);
    }
  });

  it("picks only the declared namespaces and leaves the full messages untouched", () => {
    const picked = pickMessages(ar, "[locale]/sign-in");
    expect(Object.keys(picked).sort()).toEqual(namespacesOf("[locale]/sign-in").sort());
    expect(picked.SignIn).toBe(ar.SignIn);
    expect(Object.keys(ar)).toContain("Legal");
  });
});

/* الماسح نفسه على مصادر مصطنعة: الأشكال المحسومة تُحسم، وغيرها يفشل بصوت عالٍ لا يُتخطّى. */
describe("the walker", () => {
  const known = ["A", "B", "C", "D"];
  function walk(files: Record<string, string>, entry = "/src/app/page.tsx") {
    const host: Host = {
      read: (f) => files[f] ?? null,
      srcRoot: "/src",
      messagesRoot: "/messages",
      namespaces: new Set([...known, "Error"]),
    };
    return createWalker(host).analyse(entry);
  }
  const shape = (a: ReturnType<typeof walk>) => Object.fromEntries([...a.needs].map(([k, v]) => [k, v.size]));
  const client = (body: string) => `"use client";\nimport { useTranslations } from "next-intl";\n${body}`;

  it("counts what a client component reads, with dotted namespaces and plain template literals", () => {
    const a = walk({
      "/src/app/page.tsx": `import { X } from "./x"; export default function P() { return <X />; }`,
      "/src/app/x.tsx": client("export function X() { useTranslations(`A.sub`); useTranslations('B'); return null; }"),
    });
    expect(shape(a)).toEqual({ A: 1, B: 1 });
    expect(a.problems).toEqual([]);
  });

  it("follows an aliased import and a component without the directive that a client component imports", () => {
    const a = walk({
      "/src/app/page.tsx": `import { X } from "@/x"; export default function P() { return <X />; }`,
      "/src/x.tsx": `"use client";\nimport { Shared } from "./shared"; export function X() { return <Shared />; }`,
      "/src/shared.tsx": `import { useTranslations as useT } from "next-intl"; export function Shared() { useT("C"); return null; }`,
    });
    expect(shape(a)).toEqual({ C: 1 });
  });

  it("ignores what only a server component reads, and an export nobody references", () => {
    const a = walk({
      "/src/app/page.tsx": `import { Server } from "./server"; import { Button } from "./kit"; export default function P() { return <><Server /><Button /></>; }`,
      "/src/app/server.tsx": `import { useTranslations } from "next-intl"; export function Server() { useTranslations("A"); return null; }`,
      "/src/app/kit.tsx": `"use client";\nimport { useTranslations } from "next-intl";\nexport function Button() { return null; }\nexport function Footer() { useTranslations("B"); return null; }`,
    });
    expect(shape(a)).toEqual({});
  });

  it("counts a shared component on the client side when a client component renders it", () => {
    const a = walk({
      "/src/app/page.tsx": `import { Server } from "./shared"; import { Form } from "./form"; export default function P() { return <><Server /><Form /></>; }`,
      "/src/app/shared.tsx": `import { useTranslations } from "next-intl"; export function Server() { useTranslations("A"); return null; }`,
      "/src/app/form.tsx": `"use client";\nimport { Server } from "./shared"; export function Form() { return <Server />; }`,
    });
    expect(shape(a)).toEqual({ A: 1 });
  });

  it("counts dynamic imports (next/dynamic and import()) as reachable", () => {
    const a = walk({
      "/src/app/page.tsx": `import dynamic from "next/dynamic"; const Lazy = dynamic(() => import("./lazy")); export default function P() { return <Lazy />; }`,
      "/src/app/lazy.tsx": client("export default function Lazy() { useTranslations('D'); return null; }"),
    });
    expect(shape(a)).toEqual({ D: 1 });
  });

  it("follows re-exports and `export *`", () => {
    const a = walk({
      "/src/app/page.tsx": `import { X, Y } from "./barrel"; export default function P() { return <><X /><Y /></>; }`,
      "/src/app/barrel.ts": `export { X } from "./x";\nexport * from "./y";`,
      "/src/app/x.tsx": client("export function X() { useTranslations('A'); return null; }"),
      "/src/app/y.tsx": client("export function Y() { useTranslations('B'); return null; }"),
    });
    expect(shape(a)).toEqual({ A: 1, B: 1 });
  });

  it("counts a namespace imported by name from the messages file, and rejects the whole file", () => {
    const named = walk({
      "/src/app/page.tsx": `"use client";\nimport { Error as ar } from "../../messages/ar.json"; export default function P() { return ar.title; }`,
      "/messages/ar.json": "{}",
    });
    expect(shape(named)).toEqual({ Error: 1 });
    const whole = walk({
      "/src/app/page.tsx": `"use client";\nimport all from "../../messages/ar.json"; export default function P() { return all.A.x; }`,
      "/messages/ar.json": "{}",
    });
    expect(whole.problems.map((p) => p.message)).toEqual(["استيراد ملف الرسائل كلّه في مكوّن عميل"]);
  });

  it.each([
    ["useTranslations() without a namespace", "useTranslations();", "بلا فضاء أسماء"],
    ["a non-literal namespace", "const ns = 'A'; useTranslations(ns);", "بحجّة غير حرفية"],
    ["a template literal with a substitution", "const k = 'A'; useTranslations(`${k}.x`);", "بحجّة غير حرفية"],
    ["a namespace that does not exist", "useTranslations('Nope');", "غير موجود في messages"],
    ["useTranslations passed as a value", "const hook = useTranslations; hook('A');", "قيمةً لا نداءً"],
  ])("fails loudly on %s", (_name, body, message) => {
    const a = walk({
      "/src/app/page.tsx": client(`export default function P() { ${body} return null; }`),
    });
    expect(a.problems.map((p) => p.message).join("\n")).toContain(message);
  });

  it.each([
    ["useMessages", `import { useMessages } from "next-intl"; export function P() { useMessages(); return null; }`, "useMessages"],
    ["useExtracted", `import { useExtracted } from "next-intl"; export function P() { useExtracted(); return null; }`, "useExtracted"],
    ["a namespace import of next-intl", `import * as intl from "next-intl"; export function P() { intl.useTranslations("A"); return null; }`, "بالاسم الشامل"],
    ["an import() with a computed specifier", `export function P() { const n = "x"; import(n); return null; }`, "بمحدِّد غير حرفي"],
    ["an import that does not resolve", `import { Q } from "./missing"; export function P() { return Q; }`, "تعذّر حلّ الاستيراد"],
  ])("fails loudly on %s", (_name, body, message) => {
    const a = walk({ "/src/app/page.tsx": `"use client";\n${body}` });
    expect(a.problems.map((p) => p.message).join("\n")).toContain(message);
  });

  it("does not report problems from code that never runs on the client", () => {
    const a = walk({
      "/src/app/page.tsx": `import { useMessages } from "next-intl"; export default function P() { useMessages(); return null; }`,
    });
    expect(a.problems).toEqual([]);
  });
});
