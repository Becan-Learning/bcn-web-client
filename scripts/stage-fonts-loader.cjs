// Turbopack loader (see next.config.ts): @becan/stage's default font folder, `new URL("./fonts/", import.meta.url)`,
// is a directory Turbopack cannot bundle. The Session screen always passes the folder to loadStageFonts, so the
// default only has to build: point it at the app's own /stage-fonts/.
module.exports = function stageFontsLoader(source) {
  return source.replace(
    /new URL\((["'])\.\/fonts\/\1,\s*import\.meta\.url\)/g,
    'new URL("/stage-fonts/", globalThis.location?.origin ?? "http://localhost")',
  );
};
