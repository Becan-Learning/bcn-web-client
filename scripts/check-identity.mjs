#!/usr/bin/env node
/* Identity guard (CLAUDE.md, "Identity" and "Direction"): fails when a component carries an explicit colour or a physical-direction utility.
   Run it with `pnpm check:identity`.

   1. No hex or `rgb()` colours in `.ts`/`.tsx` files under `src/`: every colour comes from the CSS variables in `src/styles/tokens.css`.
   2. No physical-direction utilities (`ml-` `mr-` `pl-` `pr-` `left-` `right-` `text-left` `text-right`): logical ones only (`ms-` `me-` `ps-` `pe-` `start-` `end-`).

   Test files are skipped: they assert on class names and use hex-like strings (URL fragments) as input. CSS files are not scanned: `tokens.css` is where colours are defined. */

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dirname, "..", "src");

const CHECKS = [
  { name: "explicit colour (hex or rgb())", pattern: /#[0-9a-fA-F]{3,8}\b|\brgba?\(/ },
  // `(?<![\w-])` keeps `form-left` and the like out; `-?` catches negative margins (`-ml-2`); `(?!to-)` skips the prose "right-to-left".
  { name: "physical-direction utility", pattern: /(?<![\w-])-?(?:ml|mr|pl|pr|left|right)-(?!to-)[0-9a-z[(]|\btext-(?:left|right)\b/ },
];

const isChecked = (name) => /\.(ts|tsx)$/.test(name) && !/\.test(-helper)?\.(ts|tsx)$/.test(name);

function* files(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else if (isChecked(entry.name)) yield path;
  }
}

const hits = [];
for (const file of files(ROOT)) {
  readFileSync(file, "utf8").split("\n").forEach((line, index) => {
    for (const { name, pattern } of CHECKS) {
      if (pattern.test(line)) hits.push(`${relative(join(ROOT, ".."), file)}:${index + 1}  ${name}: ${line.trim().slice(0, 140)}`);
    }
  });
}

if (hits.length > 0) {
  console.error(`check:identity — ${hits.length} hit(s):\n${hits.map((hit) => `  ${hit}`).join("\n")}`);
  process.exit(1);
}
console.log("check:identity — OK: no explicit colours and no physical-direction utilities in src/.");
