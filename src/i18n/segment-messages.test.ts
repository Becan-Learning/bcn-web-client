import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { createWalker, type Host } from "./message-readers.test-helper";
import { namespacesOf, pickMessages, ROOT_NOT_FOUND_NAMESPACES, SEGMENT_NAMESPACES, type Scope } from "./segments";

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

/* ملفّان يرسمان مزوّدهما بأنفسهما خارج `[locale]/layout.tsx`: شاشة الـ404 الجذرية (قائمتها `ROOT_NOT_FOUND_NAMESPACES`
   في `segments.ts`) و`global-error` (يبني رسائله من استيراد فضاءاته بالاسم من ملف الرسائل). كلاهما يُقارَن بما
   يقرؤه عميله في الاتجاهين، لا بقائمة تُكتب هنا. */
const OWN_PROVIDER = ["not-found.tsx", "global-error.tsx"];

/** المقطع الذي يغطّي الملف: أقرب مقطع مُعلَن فوق مجلّده. تخطيط المقطع نفسه لا يقع تحت مزوّده (هو الذي يرسمه)،
    إلا `[locale]/layout.tsx`: يرسم `NextIntlClientProvider` حول `children` و`DirectionProvider` بنفسه فما يقرؤه
    مكوّنٌ عميل فيه يقع تحت مزوّد `[locale]` (والخارج عن المزوّد هناك `Analytics` و`SpeedInsights` وحدهما، ويحرسه اختبار أدناه). */
function scopeOf(file: string): Scope | null {
  if (rel(file) === "[locale]/layout.tsx") return "[locale]";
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
  const covered = routeFiles.filter((f) => !OWN_PROVIDER.includes(rel(f)));

  it.each(covered.map((f) => [rel(f), f]))("%s: every namespace a client component can read on it is declared", (_name, file) => {
    const scope = scopeOf(file);
    const provided = new Set<string>(scope ? namespacesOf(scope) : []);
    const missing = needsOf(file).filter((ns) => !provided.has(ns));
    expect(missing, `\n    ${describeReaders(file, missing)}\n    المقطع: ${scope ?? "(لا مقطع: لا مزوّد فوق هذا الملف، فلا يقرأ عميلٌ منه شيئًا)"} — أعلن الفضاء في src/i18n/segments.ts`).toEqual([]);
  });

  it("the root layout has no provider above it, so no client component it renders may read messages", () => {
    expect(needsOf(`${appRoot}/layout.tsx`)).toEqual([]);
  });

  /* المزوّد المحسوب من الملف نفسه: نفتح الاتجاهين، فما يقرؤه عميلٌ ولا يصله، وما يصله ولا يقرؤه أحد. */
  function bothWays(file: string, shipped: readonly string[], reads: readonly string[]) {
    const missing = reads.filter((ns) => !shipped.includes(ns)).sort();
    const unused = shipped.filter((ns) => !reads.includes(ns)).sort();
    return { missing, unused, readers: describeReaders(file, missing) };
  }

  it("global-error.tsx ships exactly the namespaces its client component reads (derived from its own imports)", () => {
    const file = `${appRoot}/global-error.tsx`;
    const a = analyses.get(file)!;
    const shipped = [...a.imported.keys()];
    const reads = [...a.read.keys()];
    expect(reads, "الماسح لم يجد قراءات: المسار إلى global-error-content انقطع").not.toEqual([]);
    const { readers, ...diff } = bothWays(file, shipped, reads);
    expect(diff, `\n    ${readers}\n    missing: يقرؤه عميل ولا يستورده المزوّد من ملف الرسائل. unused: يستورده ولا يقرؤه أحد.`).toEqual({ missing: [], unused: [] });
  });

  it("the root not-found screen ships exactly the namespaces its client components read (ROOT_NOT_FOUND_NAMESPACES)", () => {
    const file = `${appRoot}/not-found.tsx`;
    const { readers, ...diff } = bothWays(file, ROOT_NOT_FOUND_NAMESPACES, needsOf(file));
    expect(needsOf(file), "الماسح لم يجد قراءات: المسار إلى [locale]/not-found انقطع").not.toEqual([]);
    expect(diff, `\n    ${readers}\n    missing: يقرؤه عميل ولم يُعلَن في ROOT_NOT_FOUND_NAMESPACES. unused: مُعلَن ولا يقرؤه أحد (يُشحن مع كل صفحة).`).toEqual({ missing: [], unused: [] });
  });

  it("the root not-found screen builds its messages from ROOT_NOT_FOUND_NAMESPACES", () => {
    expect(readFileSync(`${appRoot}/not-found.tsx`, "utf8")).toMatch(/pickNamespaces\(\s*\w+,\s*ROOT_NOT_FOUND_NAMESPACES\s*\)/);
  });

  it("the root layout picks the [locale] scope and passes locale + messages explicitly", () => {
    const text = readFileSync(`${appRoot}/[locale]/layout.tsx`, "utf8");
    expect(text).toMatch(/pickMessages\(await getMessages\(\{ locale \}\), "\[locale\]"\)/);
    expect(text).toMatch(/<NextIntlClientProvider locale=\{locale\} messages=\{messages\}>/);
  });

  it("nothing but Analytics and SpeedInsights is rendered in the root layout outside its provider", () => {
    const text = readFileSync(`${appRoot}/[locale]/layout.tsx`, "utf8");
    const jsx = text.slice(text.indexOf("<html"), text.lastIndexOf("</html>"));
    const outside = jsx.slice(0, jsx.indexOf("<NextIntlClientProvider")) + jsx.slice(jsx.indexOf("</NextIntlClientProvider>") + "</NextIntlClientProvider>".length);
    const tags = new Set([...outside.matchAll(/<([A-Z]\w*)/g)].map((m) => m[1]));
    expect([...tags].sort()).toEqual(["Analytics", "SpeedInsights"]);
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

  /* ما يُمرَّر عبر وحدة محلية: الشكل البسيط اليقيني يُتبَع إلى مواضع النداء، وغيره يُبلَّغ بملف وسطر. */
  describe("the hook reached through a local module", () => {
    const hooksPath = "/src/i18n/hooks.ts";
    const consumer = (imp: string, body: string) => `"use client";\n${imp}\nexport default function P() { ${body} return null; }`;

    it.each([
      ["a named re-export", { [hooksPath]: `export { useTranslations } from "next-intl";` }, `import { useTranslations } from "@/i18n/hooks";`, `useTranslations("A");`],
      ["a re-export under another name", { [hooksPath]: `export { useTranslations as useT } from "next-intl";` }, `import { useT } from "@/i18n/hooks";`, `useT("A");`],
      ["an import exported again", { [hooksPath]: `import { useTranslations } from "next-intl";\nexport { useTranslations };` }, `import { useTranslations } from "@/i18n/hooks";`, `useTranslations("A");`],
      ["an import exported again under another name", { [hooksPath]: `import { useTranslations } from "next-intl";\nexport { useTranslations as useT };` }, `import { useT } from "@/i18n/hooks";`, `useT("A");`],
      ["an aliased import exported again", { [hooksPath]: `import { useTranslations as base } from "next-intl";\nexport { base as useT };` }, `import { useT } from "@/i18n/hooks";`, `useT("A");`],
      ["a re-export that passes through a barrel", { [hooksPath]: `export { useTranslations } from "next-intl";`, "/src/i18n/barrel.ts": `export * from "./hooks";` }, `import { useTranslations } from "@/i18n/barrel";`, `useTranslations("A");`],
      ["a default re-export", { [hooksPath]: `export { useTranslations as default } from "next-intl";` }, `import useT from "@/i18n/hooks";`, `useT("A");`],
      ["a member of a namespace import of the module", { [hooksPath]: `export { useTranslations } from "next-intl";` }, `import * as hooks from "@/i18n/hooks";`, `hooks.useTranslations("A");`],
      ["a re-export from a sub-path of use-intl", { [hooksPath]: `export { useTranslations } from "use-intl/react";` }, `import { useTranslations } from "@/i18n/hooks";`, `useTranslations("A");`],
    ])("follows %s to its call sites", (_name, extra, imp, body) => {
      const a = walk({ "/src/app/page.tsx": consumer(imp, body), ...extra });
      expect(a.problems).toEqual([]);
      expect(shape(a)).toEqual({ A: 1 });
    });

    it("counts a namespace read through a re-export once per call site, with the right file", () => {
      const a = walk({
        "/src/app/page.tsx": consumer(`import { useTranslations } from "@/i18n/hooks";`, `useTranslations("A.x"); useTranslations("B");`),
        [hooksPath]: `export { useTranslations } from "next-intl";`,
      });
      expect([...a.needs.get("A")!]).toEqual(["src/app/page.tsx:3"]);
      expect(shape(a)).toEqual({ A: 1, B: 1 });
    });

    it("still rejects a namespace that does not exist when the hook comes through a re-export", () => {
      const a = walk({
        "/src/app/page.tsx": consumer(`import { useTranslations } from "@/i18n/hooks";`, `useTranslations("Nope");`),
        [hooksPath]: `export { useTranslations } from "next-intl";`,
      });
      expect(a.problems.map((p) => p.message).join("\n")).toContain("غير موجود في messages");
    });

    it.each([
      ["`export *` from next-intl", `export * from "next-intl";`, 1, "export *"],
      ["`export *` from use-intl", `\nexport * from "use-intl";`, 2, "export *"],
      ["`export *` from a sub-path of use-intl", `export * from "use-intl/react";`, 1, "export *"],
    ])("reports %s at the export, with file and line", (_name, source, line, message) => {
      const a = walk({
        "/src/app/page.tsx": consumer(`import { useTranslations } from "@/i18n/hooks";`, `useTranslations("A");`),
        [hooksPath]: source,
      });
      expect(a.problems).toContainEqual({ file: "src/i18n/hooks.ts", line, message: expect.stringContaining(message) });
      expect(shape(a)).toEqual({});
    });

    it.each([
      ["a namespace re-export of next-intl", `export * as intl from "next-intl";`, `import { intl } from "@/i18n/hooks";`, `intl.useTranslations("A");`, "بالاسم الشامل"],
      ["a re-exported useMessages", `export { useMessages } from "next-intl";`, `import { useMessages } from "@/i18n/hooks";`, `useMessages();`, "useMessages"],
      ["a re-exported useTranslations used as a value", `export { useTranslations } from "next-intl";`, `import { useTranslations } from "@/i18n/hooks";`, `const hook = useTranslations; hook("A");`, "قيمةً لا نداءً"],
      ["a re-exported useTranslations without a namespace", `export { useTranslations } from "next-intl";`, `import { useTranslations } from "@/i18n/hooks";`, `useTranslations();`, "بلا فضاء أسماء"],
      ["a member of a namespace import used as a value", `export { useTranslations } from "next-intl";`, `import * as hooks from "@/i18n/hooks";`, `const hook = hooks.useTranslations; hook("A");`, "قيمةً لا نداءً"],
    ])("reports %s where it is used", (_name, source, imp, body, message) => {
      const a = walk({ "/src/app/page.tsx": consumer(imp, body), [hooksPath]: source });
      expect(a.problems.map((p) => p.message).join("\n")).toContain(message);
      expect(shape(a)).toEqual({});
    });

    it("reports the hook exported as a value from a module (`export const`, `export default`)", () => {
      for (const source of [`import { useTranslations } from "next-intl";\nexport const useT = useTranslations;`, `import { useTranslations } from "next-intl";\nexport default useTranslations;`]) {
        const a = walk({ "/src/app/page.tsx": consumer(`import { useT } from "@/i18n/hooks"; import U from "@/i18n/hooks";`, `useT("A"); U("B");`), [hooksPath]: source });
        expect(a.problems.map((p) => `${p.file}:${p.line} ${p.message}`).join("\n")).toContain("src/i18n/hooks.ts:2 `useTranslations` تُستعمل قيمةً");
      }
    });

    it("reports a wrapper whose namespace is a parameter, in the wrapper's file and line, and a typed cast too", () => {
      for (const body of ["return useTranslations(ns);", "return useTranslations(ns as 'A');", "return useTranslations<'A'>(`${ns}`);"]) {
        const a = walk({
          "/src/app/page.tsx": consumer(`import { useNs } from "@/i18n/hooks";`, `useNs("A");`),
          [hooksPath]: `import { useTranslations } from "next-intl";\nexport function useNs(ns: string) { ${body} }`,
        });
        expect(a.problems).toContainEqual({ file: "src/i18n/hooks.ts", line: 2, message: expect.stringContaining("بحجّة غير حرفية") });
      }
    });

    it("reports a wrapper hook with a defaulted namespace parameter and an arrow wrapper", () => {
      for (const source of [`import { useTranslations } from "next-intl";\nexport function useNs(ns = "A") { return useTranslations(ns); }`, `import { useTranslations } from "next-intl";\nexport const useNs = (ns: string) => useTranslations(ns);`]) {
        const a = walk({ "/src/app/page.tsx": consumer(`import { useNs } from "@/i18n/hooks";`, `useNs("A");`), [hooksPath]: source });
        expect(a.problems.map((p) => p.message).join("\n")).toContain("بحجّة غير حرفية");
      }
    });

    it("says nothing about a re-export that only a server component reaches", () => {
      for (const source of [`export { useTranslations } from "next-intl";`, `export * from "next-intl";`, `import { useTranslations } from "next-intl";\nexport const useT = useTranslations;`]) {
        const a = walk({
          "/src/app/page.tsx": `import { useTranslations, useT } from "@/i18n/hooks"; export default function P() { useTranslations("A"); return null; }`,
          [hooksPath]: source,
        });
        expect(a.problems).toEqual([]);
        expect(shape(a)).toEqual({});
      }
    });

    it("follows a messages namespace re-exported from the JSON by a local module", () => {
      const a = walk({
        "/src/app/page.tsx": consumer(`import { Error as e } from "@/i18n/msgs";`, `e.title;`),
        "/src/i18n/msgs.ts": `export { Error } from "../../messages/ar.json";`,
        "/messages/ar.json": "{}",
      });
      expect(a.problems).toEqual([]);
      expect(shape(a)).toEqual({ Error: 1 });
    });
  });

  describe("sub-paths of the intl packages", () => {
    it.each([
      ["use-intl/react", `import { useTranslations } from "use-intl/react"; export function P() { useTranslations("A"); return null; }`],
      ["use-intl", `import { useTranslations } from "use-intl"; export function P() { useTranslations("A"); return null; }`],
    ])("resolves useTranslations from %s", (_name, body) => {
      const a = walk({ "/src/app/page.tsx": `"use client";\n${body}` });
      expect(a.problems).toEqual([]);
      expect(shape(a)).toEqual({ A: 1 });
    });

    it.each([
      ["useMessages from use-intl/react", `import { useMessages } from "use-intl/react"; export function P() { useMessages(); return null; }`, "useMessages"],
      ["createTranslator from use-intl/core", `import { createTranslator } from "use-intl/core"; export function P() { createTranslator({ locale: "ar" }); return null; }`, "createTranslator"],
      ["a namespace import of use-intl/react", `import * as intl from "use-intl/react"; export function P() { intl.useTranslations("A"); return null; }`, "بالاسم الشامل"],
      ["an unknown sub-path of next-intl", `import { useTranslations } from "next-intl/react"; export function P() { useTranslations("A"); return null; }`, "مسار فرعي"],
      ["an unknown sub-path of use-intl", `import { useTranslations } from "use-intl/internal"; export function P() { useTranslations("A"); return null; }`, "مسار فرعي"],
      ["an unknown sub-path imported only for effect", `import "next-intl/react"; export function P() { return null; }`, "مسار فرعي"],
      ["an unknown sub-path re-exported", `export { useTranslations } from "next-intl/react";`, "مسار فرعي"],
    ])("fails loudly on %s", (_name, body, message) => {
      const a = walk({ "/src/app/page.tsx": `"use client";\n${body}` });
      expect(a.problems.map((p) => p.message).join("\n")).toContain(message);
    });

    it.each([
      ["next-intl/server", `import { getTranslations } from "next-intl/server"; export async function P() { await getTranslations("A"); return null; }`],
      ["next-intl/navigation", `import { createNavigation } from "next-intl/navigation"; export const { Link } = createNavigation();`],
      ["next-intl/routing", `import { defineRouting } from "next-intl/routing"; export const routing = defineRouting({ locales: ["ar"], defaultLocale: "ar" });`],
      ["use-intl/format-message", `import { formatMessage } from "use-intl/format-message"; export function P() { formatMessage("x"); return null; }`],
    ])("ignores %s, which reads nothing from the client provider", (_name, body) => {
      for (const directive of [`"use client";\n`, ""]) {
        const a = walk({ "/src/app/page.tsx": `${directive}${body}` });
        expect(a.problems).toEqual([]);
        expect(shape(a)).toEqual({});
      }
    });
  });

  describe("other ways to load a module", () => {
    const y = client("export function Y() { useTranslations('B'); return null; }");

    it("follows `require()` of a client component", () => {
      const a = walk({
        "/src/app/page.tsx": `const { Y } = require("./y");\nexport default function P() { return <Y />; }`,
        "/src/app/y.tsx": y,
      });
      expect(a.problems).toEqual([]);
      expect(shape(a)).toEqual({ B: 1 });
    });

    it("follows `require()` inside a client component", () => {
      const a = walk({
        "/src/app/page.tsx": `"use client";\nexport default function P() { const m = require("./y"); return m.Y(); }`,
        "/src/app/y.tsx": y,
      });
      expect(shape(a)).toEqual({ B: 1 });
    });

    it("follows `import x = require()` of a client component", () => {
      const a = walk({
        "/src/app/page.tsx": `import m = require("./y");\nexport default function P() { return m.Y(); }`,
        "/src/app/y.tsx": y,
      });
      expect(a.problems).toEqual([]);
      expect(shape(a)).toEqual({ B: 1 });
    });

    it.each([
      ["a `require()` that does not resolve", `"use client";\nexport function P() { return require("./missing"); }`, "تعذّر حلّ الاستيراد"],
      ["a `require()` with a computed specifier", `"use client";\nexport function P() { const n = "./y"; return require(n); }`, "`require()` بمحدِّد غير حرفي"],
      ["a `require()` of next-intl", `"use client";\nexport function P() { const { useTranslations } = require("next-intl"); return useTranslations("A"); }`, "next-intl"],
      ["an `import()` of next-intl", `"use client";\nexport async function P() { const { useTranslations } = await import("next-intl"); return useTranslations("A"); }`, "next-intl"],
      ["an `import()` of an unknown sub-path", `"use client";\nexport async function P() { return import("use-intl/internal"); }`, "مسار فرعي"],
      ["an `import()` of the whole messages file", `"use client";\nexport async function P() { return import("../../messages/ar.json"); }`, "لملف الرسائل كلّه"],
      ["an `import x = require()` of next-intl", `"use client";\nimport intl = require("next-intl");\nexport function P() { return intl.useTranslations("A"); }`, "بالاسم الشامل"],
      ["an `import x = require()` that does not resolve", `"use client";\nimport m = require("./missing");\nexport function P() { return m.x; }`, "تعذّر حلّ الاستيراد"],
    ])("fails loudly on %s", (_name, source, message) => {
      const a = walk({ "/src/app/page.tsx": source, "/messages/ar.json": "{}" });
      expect(a.problems.map((p) => p.message).join("\n")).toContain(message);
    });

    it("does not report a `require()` of a plain package or an asset", () => {
      const a = walk({ "/src/app/page.tsx": `"use client";\nexport function P() { require("./theme.css"); return require("clsx"); }` });
      expect(a.problems).toEqual([]);
    });

    it("follows a side-effect import to what the module runs at load time", () => {
      const a = walk({
        "/src/app/page.tsx": `import "./register";\nexport default function P() { return null; }`,
        "/src/app/register.ts": `import { Y } from "./y";\nregistry.push(Y);`,
        "/src/app/y.tsx": y,
      });
      expect(a.problems).toEqual([]);
      expect(shape(a)).toEqual({ B: 1 });
    });

    it("follows a side-effect import through another side-effect import", () => {
      const a = walk({
        "/src/app/page.tsx": `"use client";\nimport "./outer";\nexport default function P() { return null; }`,
        "/src/app/outer.ts": `import "./inner";`,
        "/src/app/inner.tsx": `import { Y } from "./y";\nexport const node = <Y />;`,
        "/src/app/y.tsx": y,
      });
      expect(a.problems).toEqual([]);
      expect(shape(a)).toEqual({ B: 1 });
    });

    it("does not count components a side-effect-imported module only declares", () => {
      const a = walk({
        "/src/app/page.tsx": `import "./lib";\nexport default function P() { return null; }`,
        "/src/app/lib.tsx": y,
      });
      expect(a.problems).toEqual([]);
      expect(shape(a)).toEqual({});
    });

    it("reports a problem found at the top level of a side-effect-imported client module", () => {
      const a = walk({
        "/src/app/page.tsx": `import "./boot";\nexport default function P() { return null; }`,
        "/src/app/boot.tsx": client("useTranslations();"),
      });
      expect(a.problems).toContainEqual({ file: "src/app/boot.tsx", line: 3, message: expect.stringContaining("بلا فضاء أسماء") });
    });

    it("reports a side-effect import that does not resolve, and ignores styles and packages", () => {
      const bad = walk({ "/src/app/page.tsx": `"use client";\nimport "./missing";\nexport default function P() { return null; }` });
      expect(bad.problems).toContainEqual({ file: "src/app/page.tsx", line: 2, message: expect.stringContaining("تعذّر حلّ الاستيراد") });
      const fine = walk({ "/src/app/page.tsx": `"use client";\nimport "./theme.css";\nimport "server-only";\nexport default function P() { return null; }` });
      expect(fine.problems).toEqual([]);
    });

    it("does not report a side-effect import that only a server component reaches", () => {
      const a = walk({
        "/src/app/page.tsx": `import "./missing";\nexport default function P() { return null; }`,
      });
      expect(a.problems).toEqual([]);
    });
  });

  it("does not report problems from code that never runs on the client", () => {
    const a = walk({
      "/src/app/page.tsx": `import { useMessages } from "next-intl"; export default function P() { useMessages(); return null; }`,
    });
    expect(a.problems).toEqual([]);
  });
});
