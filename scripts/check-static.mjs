#!/usr/bin/env node
/* حارس الرسم: يقرأ مخرجات `pnpm build` ويفشل إن صارت صفحة ثابتة ديناميكية أو
   العكس. يُشغَّل بعد البناء: `pnpm build && pnpm check:static`.

   لماذا مخرجات البناء لا الاختبارات: ما يجعل صفحة ديناميكية قراءةُ ترويسات أو
   كوكي أو `searchParams` في أي نقطة من شجرتها (مزوّد، مكوّن مشترك، مسار الـ404)،
   ولا يظهر هذا إلا للبناء. وقد مرّ الانحدار بالاختبارات مرتين (404 يصير 500،
   و`/checkout` تُبنى ثابتةً حين يتوقف الخادم).

   والجواب لا يتوقف على حال الخادم وقت البناء: يُنظر فقط **هل رُسم المسار
   مسبقًا** (`.next/prerender-manifest.json`) لا في قيم `revalidate` ولا في
   المحتوى؛ فصفحة بُنيت بصفحة الخطأ أو بالبيانات الكاملة تُحسب ثابتةً سواء. */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/* ————— القائمتان: المكان الوحيد للتعديل ————— */

/* ثابتة بكلتا اللغتين. المسار بلا بادئة لغة؛ `/` اللاندينج. */
const MUST_BE_STATIC = [
  "/",
  "/contact",
  "/cookies",
  "/faq",
  "/maintenance",
  "/privacy",
  "/refunds",
  "/request",
  "/request/sent",
  "/status",
  "/terms",
];

/* ديناميكية عمدًا (تقرأ جلسة أو `searchParams` أو بيانات الطالب). `/*` في
   آخر المسار يعني المسار وكل ما تحته. */
const MUST_BE_DYNAMIC = [
  "/checkout",
  "/checkout/result",
  "/plans",
  "/courses",
  "/home",
  "/settings/*",
  "/sign-in",
  "/join",
  "/session/[code]/[n]",
];

/* ————— الفحص ————— */

const LOCALES = ["ar", "en"];
const buildDir = process.argv[2] ?? ".next";

function readJson(name) {
  const file = join(buildDir, name);
  if (!existsSync(file)) {
    console.error(`check:static — لم أجد ${file}. شغّل \`pnpm build\` أولًا (أو مرّر مجلد البناء وسيطًا).`);
    process.exit(2);
  }
  return JSON.parse(readFileSync(file, "utf8"));
}

const prerender = readJson("prerender-manifest.json");
const appRoutes = new Set(Object.values(readJson("app-path-routes-manifest.json")));

const prerenderedPaths = new Set(Object.keys(prerender.routes));

const sourceOf = (path) => (path === "/" ? "/[locale]" : `/[locale]${path}`);
const publicPathOf = (locale, path) => (path === "/" ? `/${locale}` : `/${locale}${path}`);

const problems = [];

for (const path of MUST_BE_STATIC) {
  if (!appRoutes.has(sourceOf(path))) {
    problems.push(`${path}: لا مسار بهذا الاسم في التطبيق — حدّث MUST_BE_STATIC في scripts/check-static.mjs`);
    continue;
  }
  for (const locale of LOCALES) {
    const built = publicPathOf(locale, path);
    if (!prerenderedPaths.has(built)) {
      problems.push(`${built}: يجب أن تكون مُسبَقة الرسم (ثابتة) لكنها ليست في prerender-manifest.json`);
    }
  }
}

const dynamicRoutes = [];
for (const entry of MUST_BE_DYNAMIC) {
  const withChildren = entry.endsWith("/*");
  const path = withChildren ? entry.slice(0, -2) : entry;
  const matched = [...appRoutes].filter(
    (route) => route === sourceOf(path) || (withChildren && route.startsWith(`${sourceOf(path)}/`)),
  );
  if (matched.length === 0) {
    problems.push(`${entry}: لا مسار بهذا الاسم في التطبيق — حدّث MUST_BE_DYNAMIC في scripts/check-static.mjs`);
    continue;
  }
  dynamicRoutes.push(...matched);
  for (const route of matched) {
    const builtPaths = Object.entries(prerender.routes)
      .filter(([, value]) => value.srcRoute === route)
      .map(([built]) => built);
    if (builtPaths.length > 0) {
      problems.push(
        `${route}: يجب أن تكون ديناميكية لكنها رُسمت مسبقًا (${builtPaths.join("، ")}). `
          + "غالبًا خرجت قبل أي قراءة طلب (`searchParams` · `headers()` · `cookies()` · `connection()`) "
          + "في فرع لا يبلغه البناء.",
      );
    }
  }
}

if (problems.length > 0) {
  console.error("check:static — فشل:\n");
  for (const problem of problems) console.error(`  ✗ ${problem}`);
  console.error(`\n${problems.length} مشكلة. القائمتان في أعلى scripts/check-static.mjs.`);
  process.exit(1);
}

const classified = new Set([...MUST_BE_STATIC.map(sourceOf), ...dynamicRoutes]);
const unclassified = [...appRoutes].filter((route) => route.startsWith("/[locale]") && !classified.has(route));
console.log(
  `check:static — سليم: ${MUST_BE_STATIC.length} صفحة ثابتة × ${LOCALES.length} لغتين، `
    + `و${dynamicRoutes.length} مسارًا ديناميكيًّا.`,
);
if (unclassified.length > 0) {
  console.log(`  (غير مصنَّفة في القائمتين، لا تُفحص: ${unclassified.join(" · ")})`);
}
