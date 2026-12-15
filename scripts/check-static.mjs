#!/usr/bin/env node
/* Rendering guard: reads the output of `pnpm build` and fails if a static page
   became dynamic or the reverse. Run it after the build: `pnpm build && pnpm check:static`.

   Why the build output and not the tests: what makes a page dynamic is a read of headers,
   cookies or `searchParams` at any point in its tree (a provider, a shared component, the 404 path),
   and this only shows up in the build. The regression got past the tests twice (a 404 turning into a 500,
   and `/checkout` being built static when the backend is down).

   The answer does not depend on the state of the backend at build time: it only looks at **whether the path
   was prerendered** (`.next/prerender-manifest.json`), not at `revalidate` values or at
   the content; so a page built with the error page or with full data counts as static either way. */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/* ————— The two lists: the only place to edit ————— */

/* Static in both languages. The path has no language prefix; `/` is the landing page. */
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

/* Dynamic on purpose (they read a session, `searchParams` or the student's data). `/*` at
   the end of a path means the path and everything under it. */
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

/* ————— The check ————— */

const LOCALES = ["ar", "en"];
const buildDir = process.argv[2] ?? ".next";

function readJson(name) {
  const file = join(buildDir, name);
  if (!existsSync(file)) {
    console.error(`check:static — could not find ${file}. Run \`pnpm build\` first (or pass the build folder as an argument).`);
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
    problems.push(`${path}: no route by this name in the app — update MUST_BE_STATIC in scripts/check-static.mjs`);
    continue;
  }
  for (const locale of LOCALES) {
    const built = publicPathOf(locale, path);
    if (!prerenderedPaths.has(built)) {
      problems.push(`${built}: must be prerendered (static) but is not in prerender-manifest.json`);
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
    problems.push(`${entry}: no route by this name in the app — update MUST_BE_DYNAMIC in scripts/check-static.mjs`);
    continue;
  }
  dynamicRoutes.push(...matched);
  for (const route of matched) {
    const builtPaths = Object.entries(prerender.routes)
      .filter(([, value]) => value.srcRoute === route)
      .map(([built]) => built);
    if (builtPaths.length > 0) {
      problems.push(
        `${route}: must be dynamic but was prerendered (${builtPaths.join(", ")}). `
          + "It most likely returned before any request read (`searchParams` · `headers()` · `cookies()` · `connection()`) "
          + "in a branch the build does not reach.",
      );
    }
  }
}

if (problems.length > 0) {
  console.error("check:static — failed:\n");
  for (const problem of problems) console.error(`  ✗ ${problem}`);
  console.error(`\n${problems.length} problem(s). The two lists are at the top of scripts/check-static.mjs.`);
  process.exit(1);
}

const classified = new Set([...MUST_BE_STATIC.map(sourceOf), ...dynamicRoutes]);
const unclassified = [...appRoutes].filter((route) => route.startsWith("/[locale]") && !classified.has(route));
console.log(
  `check:static — OK: ${MUST_BE_STATIC.length} static pages × ${LOCALES.length} languages, `
    + `and ${dynamicRoutes.length} dynamic routes.`,
);
if (unclassified.length > 0) {
  console.log(`  (not classified in either list, not checked: ${unclassified.join(" · ")})`);
}
