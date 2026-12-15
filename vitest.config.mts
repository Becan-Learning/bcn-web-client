import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { stageVersionFrom } from "./src/lib/session/stage-version.ts";

/* What `next.config.ts` injects into the client: taken from the same source (`package.json`), not from a second copy */
const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { dependencies: Record<string, string> };

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  oxc: { jsx: { runtime: "automatic" } },
  test: { environment: "node", env: { NEXT_PUBLIC_STAGE_VERSION: stageVersionFrom(pkg.dependencies["@becan/stage"]) } },
});
