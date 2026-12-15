/* The bundled bcn-stage version: its only source is the dependency spec in `package.json` (`file:vendor/becan-stage-<n>.tgz`), which `scripts/update-stage.sh` writes.
   The fonts folder `public/stage-fonts/<n>/` is named from it (the new engine's font is not read from an old copy in the browser cache), and `STAGE_FONTS_URL` is built from it.
   No project files are imported here so that `next.config.ts` and `vitest.config.ts` can import it by a relative path. */

export function stageVersionFrom(spec: string): string {
  const match = /becan-stage-(\d+\.\d+\.\d+)\.tgz$/.exec(spec);
  if (!match) throw new Error(`Cannot read the bcn-stage version from the dependency "${spec}" (expected file:vendor/becan-stage-<n>.tgz)`);
  return match[1];
}
