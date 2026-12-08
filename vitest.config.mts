import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { stageVersionFrom } from "./src/lib/session/stage-version";

/* ما يحقنه `next.config.ts` في العميل: من مصدره نفسه (`package.json`) لا من نسخة ثانية */
const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { dependencies: Record<string, string> };

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  oxc: { jsx: { runtime: "automatic" } },
  test: { environment: "node", env: { NEXT_PUBLIC_STAGE_VERSION: stageVersionFrom(pkg.dependencies["@becan/stage"]) } },
});
