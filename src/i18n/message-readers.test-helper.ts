import ts from "typescript";

/* Message-read scanner: a test aid for `segment-messages.test.ts`; it does not enter the app bundle.

   The question: starting from a route file (`page` · `layout` · `template` · `default` · `loading` · `error` · `not-found`
   · `global-error`), which namespaces (`Namespace`) of `messages/` may a client component rendered on this route read? Those
   and only those must reach the browser.

   **The method: as close as possible to what is actually rendered, not only what is imported.** A module is not taken whole: it is split into
   its top-level declarations (function · constant · class), and each declaration is followed through the names it mentions, so from a module only what the
   importer mentioned is reached (importing `PrimaryButton` does not drag in the rest of its file). The server/client boundary:
   - a file with a `"use client"` directive starts client mode for everything reached from it;
   - a file without a directive inherits it from its importer: server if a server imports it, client if a client imports it (it may render on both sides, so it is analysed in both modes);
   - server mode reads nothing from the provider (`useTranslations` there reads the request config), so its reads are not recorded.
   - A dynamic import (`import()` · `require()` · `next/dynamic` · `lazy`) counts as reached with all its exports;
     a bare import (`import "./register"`) runs only what is at the top of its module (the names it mentions), not its exports.

   **The forms that are followed:** `useTranslations("Ns")` and `useTranslations("Ns.Sub")` (a literal or a template without substitutions)
   from `next-intl`, `use-intl` or `use-intl/react`, even under an alias, even when passed through a local module that re-exports it by name
   (`export { useTranslations [as x] } from "next-intl"` or importing and exporting it, through any number of modules,
   local `export *`, and a member of a local namespace import `hooks.useTranslations(…)`), and a namespace imported by name from the messages file
   (even when a local module re-exports it). **What counts is the call, not the export:** a re-export is resolved at the call sites.

   **Anything that cannot be resolved statically is reported as a problem** (file and line), not skipped: `useTranslations()` without a name or with a non-literal name
   (including any function or hook that wraps it and receives the namespace as a parameter: it is reported inside the wrapper), `useMessages` and `useExtracted`
   and `createTranslator`, importing the whole messages file, importing `next-intl` as a namespace import (`* as` · `import x = require`)
   and exporting it (`export * as`), passing `useTranslations` as a value (`const f = useTranslations` · `export default`),
   `export *` from the translation package (it is not known which of its names pass through), using a local module that re-exports the hook as a block
   (`hooks[…]` · destructuring) instead of a named member, `import()` and `require()` with a non-literal specifier or for the translation package,
   and a sub-path of `next-intl` or `use-intl` that is not in the lists below (review it, then add it to one of them). The sub-paths
   that read nothing from the client provider (`next-intl/server` · `/navigation` · `/routing`…) are ignored as before, in both modes.
   The form used in `src/` is `useTranslations("Ns")` and `useTranslations("Ns.Sub")` from `next-intl`. */

export type Host = {
  /** The text of the file, or `null` if it does not exist. */
  read(file: string): string | null;
  /** The absolute root of `src` (to resolve `@/…`). */
  srcRoot: string;
  /** The absolute root of the `messages` folder. */
  messagesRoot: string;
  /** The namespaces that actually exist (the root keys in `messages/ar.json`). */
  namespaces: ReadonlySet<string>;
};

export type Problem = { file: string; line: number; message: string };
export type Analysis = {
  /** Namespace → read sites (`file:line`): `read` and `imported` together. */
  needs: Map<string, Set<string>>;
  /** Those read with `useTranslations` (a provider carries the namespace). */
  read: Map<string, Set<string>>;
  /** And those imported by name from the messages file (a provider the file builds itself, like `global-error-content`). */
  imported: Map<string, Set<string>>;
  problems: Problem[];
};

/** An import binding or the end of a re-export chain: a package (`file` empty) or a file. */
type Binding = { spec: string; file: string | null; name: string };
/** The first argument of a call: nothing · a literal string · anything else. */
type Arg = { kind: "none" } | { kind: "literal"; text: string } | { kind: "other" };
/** A mention of an imported name (as a call, a value or a member `ns.member`): resolved at analysis time, not at read time, since modules are loaded lazily. */
type Site = { local: string; member?: string; line: number; call: Arg | null };
type Decl = {
  id: number;
  names: string[];
  refs: Set<string>;
  dynamic: Set<string>;
  /** Modules of which only the top runs (`import "./register"`). */
  sideEffects: Set<string>;
  sites: Site[];
  problems: { message: string; line: number }[];
  /** A declaration without a name (a module-level expression): it runs as soon as the module is imported. */
  always: boolean;
  /** A constant or default export whose start is evaluated when the module loads (not a function or a class): followed when the module is loaded only for its effect. */
  eager: boolean;
};
type Module = {
  file: string;
  isClient: boolean;
  decls: Decl[];
  byName: Map<string, Decl[]>;
  imports: Map<string, Binding>;
  exports: Map<string, { local: string } | { from: string; name: string } | { pkg: string; name: string }>;
  stars: string[];
};

const EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs"];
const ASSET = /\.(css|svg|png|jpe?g|webp|avif|ico|woff2?|ttf|mp3|pdf)$/;
/* These read the messages without a specific namespace, so what their users need is not known. */
const UNRESOLVABLE_READERS = new Set(["useMessages", "useExtracted", "_useExtracted", "createTranslator"]);
/* The paths of the two translation packages and what they export (from `exports` in each one's `package.json`):
   - `hooks`: export hooks that read the client provider (`useTranslations`…): analysed by name.
   - `inert`: read nothing from it (server config · navigation · routing · the plugin · formatting a message you already hold); ignored.
   - Any other sub-path is `unknown`: reported until it is reviewed and added to one of the two lists. */
const INTL_HOOK_SPECS = new Set(["next-intl", "use-intl", "use-intl/react", "use-intl/core"]);
const INTL_INERT_SPECS = new Set([
  "next-intl/server",
  "next-intl/navigation",
  "next-intl/routing",
  "next-intl/middleware",
  "next-intl/plugin",
  "next-intl/config",
  "next-intl/extractor",
  "next-intl/extractor/extractionLoader",
  "next-intl/extractor/catalogLoader",
  "use-intl/format-message",
  "use-intl/format-message/format-only",
]);

function intlKind(spec: string): "hooks" | "inert" | "unknown" | null {
  if (INTL_HOOK_SPECS.has(spec)) return "hooks";
  if (INTL_INERT_SPECS.has(spec)) return "inert";
  return /^(next-intl|use-intl)(\/|$)/.test(spec) ? "unknown" : null;
}

const unknownSubpath = (spec: string) => `unknown sub-path «${spec}» of the translation package: it is not known whether it reads messages (check its exports, then add it to the scanner's lists)`;

export function createWalker(host: Host) {
  const modules = new Map<string, Module>();

  function resolveSpec(from: string, spec: string): { file: string | null; problem?: string } {
    let base: string;
    if (spec.startsWith("@/")) base = `${host.srcRoot}/${spec.slice(2)}`;
    else if (spec.startsWith(".")) base = normalize(`${dirname(from)}/${spec}`);
    else return { file: null };
    if (ASSET.test(base)) return { file: null };
    const candidates = [base, ...EXTENSIONS.map((e) => base + e), ...EXTENSIONS.map((e) => `${base}/index${e}`)];
    for (const c of candidates) if (host.read(c) !== null) return { file: c };
    return { file: null, problem: `could not resolve the import «${spec}»` };
  }

  function load(file: string): Module {
    const cached = modules.get(file);
    if (cached) return cached;
    const text = host.read(file) ?? "";
    const mod = parse(file, text);
    modules.set(file, mod);
    return mod;
  }

  const isMessagesFile = (f: string) => f.startsWith(`${host.messagesRoot}/`);

  /* The end an imported name reaches after following the re-exports: a package or the messages file, and `null` if it ends at a local declaration
     (the scanner analyses that one itself). It runs at analysis time, not at read time: loading a module from inside another read loops on cycles. */
  function bindingLeaf(b: Binding, trail: Set<string>): Binding | null {
    if (!b.file) return { spec: b.spec, file: null, name: b.name };
    if (isMessagesFile(b.file)) return b;
    if (b.name === "*") return null;
    return exportLeaf(b.file, b.name, trail);
  }

  function exportLeaf(file: string, name: string, trail: Set<string>): Binding | null {
    if (name === "*") return null;
    if (isMessagesFile(file)) return { spec: "", file, name };
    if (file.endsWith(".json")) return null;
    const key = `${file}#${name}`;
    if (trail.has(key)) return null;
    trail.add(key);
    const e = load(file).exports.get(name);
    if (!e) {
      for (const star of load(file).stars) {
        const found = exportLeaf(star, name, trail);
        if (found) return found;
      }
      return null;
    }
    if ("pkg" in e) return { spec: e.pkg, file: null, name: e.name };
    if ("local" in e) {
      const mod = load(file);
      if (mod.byName.has(e.local)) return null;
      const b = mod.imports.get(e.local);
      return b ? bindingLeaf(b, trail) : null;
    }
    return exportLeaf(e.from, e.name, trail);
  }

  /** Does a local module reach the translation hook through any of its exports? (for its use as a block without a named member). */
  function exportsIntlHooks(file: string, seen = new Set<string>()): boolean {
    if (seen.has(file) || isMessagesFile(file) || file.endsWith(".json")) return false;
    seen.add(file);
    const mod = load(file);
    for (const [name, e] of mod.exports) {
      if ("from" in e && e.name === "*") {
        if (exportsIntlHooks(e.from, seen)) return true;
        continue;
      }
      const leaf = exportLeaf(file, name, new Set());
      if (leaf && !leaf.file && intlKind(leaf.spec) === "hooks") return true;
    }
    return mod.stars.some((star) => exportsIntlHooks(star, seen));
  }

  function parse(file: string, text: string): Module {
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const lineOf = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
    const mod: Module = { file, isClient: false, decls: [], byName: new Map(), imports: new Map(), exports: new Map(), stars: [] };

    for (const s of sf.statements) {
      if (ts.isExpressionStatement(s) && ts.isStringLiteral(s.expression)) {
        if (s.expression.text === "use client") mod.isClient = true;
        continue;
      }
      break;
    }

    /* Imports first: the local names are needed to analyse the declarations. */
    const importProblems: { message: string; line: number }[] = [];
    const sideEffects = new Set<string>();
    /* A package without a file: an unknown sub-path of the translation package is reported; anything else does not concern us. */
    const packageProblem = (spec: string, line: number) => {
      if (intlKind(spec) === "unknown") importProblems.push({ message: unknownSubpath(spec), line });
    };
    for (const s of sf.statements) {
      if (ts.isImportEqualsDeclaration(s) && !s.isTypeOnly && ts.isExternalModuleReference(s.moduleReference)) {
        const arg = s.moduleReference.expression;
        if (!ts.isStringLiteral(arg)) continue;
        const r = resolveSpec(file, arg.text);
        if (r.problem) importProblems.push({ message: r.problem, line: lineOf(s) });
        else if (!r.file) packageProblem(arg.text, lineOf(s));
        mod.imports.set(s.name.text, { spec: arg.text, file: r.file, name: "*" });
        continue;
      }
      if (!ts.isImportDeclaration(s) || s.importClause?.isTypeOnly) continue;
      const spec = (s.moduleSpecifier as ts.StringLiteral).text;
      const r = resolveSpec(file, spec);
      if (r.problem) importProblems.push({ message: r.problem, line: lineOf(s) });
      else if (!r.file) packageProblem(spec, lineOf(s));
      if (!s.importClause) {
        if (r.file && !isMessagesFile(r.file)) sideEffects.add(r.file);
        continue;
      }
      const add = (local: string, name: string) => mod.imports.set(local, { spec, file: r.file, name });
      if (s.importClause.name) add(s.importClause.name.text, "default");
      const nb = s.importClause.namedBindings;
      if (nb && ts.isNamespaceImport(nb)) add(nb.name.text, "*");
      if (nb && ts.isNamedImports(nb)) {
        for (const el of nb.elements) if (!el.isTypeOnly) add(el.name.text, (el.propertyName ?? el.name).text);
      }
    }

    let nextId = 0;
    const runsAtLoad = (init: ts.Expression | undefined) => {
      let e = init;
      while (e && (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isSatisfiesExpression(e) || ts.isNonNullExpression(e))) e = e.expression;
      return !!e && !ts.isArrowFunction(e) && !ts.isFunctionExpression(e) && !ts.isClassExpression(e);
    };
    const addDecl = (names: string[], node: ts.Node | null, always = false, eager = false): Decl => {
      const d: Decl = { id: nextId++, names, refs: new Set(), dynamic: new Set(), sideEffects: new Set(), sites: [], problems: [], always, eager };
      if (node) analyseNode(node, d);
      mod.decls.push(d);
      for (const n of names) mod.byName.set(n, [...(mod.byName.get(n) ?? []), d]);
      return d;
    };

    /* Collects the names a declaration mentions, the sites where an imported name is mentioned, and the problems. Types do not run, so they are not counted. */
    function analyseNode(root: ts.Node, d: Decl) {
      /* Target of `import()` and `require()`: a local file is reached with all its exports, and the translation package and the messages file are not analysed here. */
      const dynamicTarget = (spec: string, form: string, line: number) => {
        const r = resolveSpec(file, spec);
        if (r.file && isMessagesFile(r.file)) d.problems.push({ message: `${form} of the whole messages file in a client component`, line });
        else if (r.file) d.dynamic.add(r.file);
        else if (r.problem) d.problems.push({ message: r.problem, line });
        else if (intlKind(spec) === "hooks") d.problems.push({ message: `${form} of «${spec}»: what is read from it cannot be resolved statically`, line });
        else if (intlKind(spec) === "unknown") d.problems.push({ message: unknownSubpath(spec), line });
      };
      const argOf = (call: ts.CallExpression): Arg => {
        const arg = call.arguments[0];
        if (!arg) return { kind: "none" };
        if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) return { kind: "literal", text: arg.text };
        return { kind: "other" };
      };
      const visit = (n: ts.Node): void => {
        if (ts.isTypeNode(n) && !ts.isExpressionWithTypeArguments(n)) return;
        if (ts.isTypeAliasDeclaration(n) || ts.isInterfaceDeclaration(n)) return;
        if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) {
          const arg = n.arguments[0];
          if (arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))) dynamicTarget(arg.text, "`import()`", lineOf(n));
          else d.problems.push({ message: "`import()` with a non-literal specifier: it is not known what is loaded", line: lineOf(n) });
          return;
        }
        if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "require" && !mod.imports.has("require")) {
          const arg = n.arguments[0];
          if (arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))) dynamicTarget(arg.text, "`require()`", lineOf(n));
          else d.problems.push({ message: "`require()` with a non-literal specifier: it is not known what is loaded", line: lineOf(n) });
          return;
        }
        if (ts.isCallExpression(n)) {
          /* A called import (`f(…)` or `ns.f(…)`): whether it is the translation hook is resolved after following the re-exports, so it is not decided here. */
          const callee = n.expression;
          const local = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) ? callee.expression.text : null;
          if (local && mod.imports.has(local)) {
            d.refs.add(local);
            d.sites.push({ local, member: ts.isPropertyAccessExpression(callee) ? callee.name.text : undefined, line: lineOf(n), call: argOf(n) });
            n.arguments.forEach((a) => visit(a));
            return;
          }
        }
        if (ts.isIdentifier(n)) {
          d.refs.add(n.text);
          if (mod.imports.has(n.text)) d.sites.push({ local: n.text, line: lineOf(n), call: null });
          return;
        }
        if (ts.isPropertyAccessExpression(n)) {
          if (ts.isIdentifier(n.expression) && mod.imports.has(n.expression.text)) {
            d.refs.add(n.expression.text);
            d.sites.push({ local: n.expression.text, member: n.name.text, line: lineOf(n), call: null });
            return;
          }
          return void visit(n.expression);
        }
        if (ts.isPropertyAssignment(n)) {
          if (ts.isComputedPropertyName(n.name)) visit(n.name);
          return void visit(n.initializer);
        }
        if (ts.isBindingElement(n)) {
          if (n.propertyName && ts.isComputedPropertyName(n.propertyName)) visit(n.propertyName);
          if (n.initializer) visit(n.initializer);
          return;
        }
        if (ts.isJsxAttribute(n)) return void (n.initializer && visit(n.initializer));
        if (ts.isMethodDeclaration(n) || ts.isPropertyDeclaration(n)) {
          if (ts.isComputedPropertyName(n.name)) visit(n.name);
          return void ts.forEachChild(n, (c) => (c === n.name ? undefined : visit(c)));
        }
        ts.forEachChild(n, (c) => visit(c));
      };
      visit(root);
    }

    const hasModifier = (n: ts.Node, kind: ts.SyntaxKind) => ts.canHaveModifiers(n) && !!ts.getModifiers(n)?.some((m) => m.kind === kind);

    for (const s of sf.statements) {
      if (ts.isImportDeclaration(s) || ts.isImportEqualsDeclaration(s)) continue;
      if (ts.isExportDeclaration(s)) {
        if (s.isTypeOnly) continue;
        if (s.moduleSpecifier) {
          const spec = (s.moduleSpecifier as ts.StringLiteral).text;
          const r = resolveSpec(file, spec);
          if (!r.file) {
            const problem = (message: string) => addDecl([], null, true).problems.push({ message, line: lineOf(s) });
            if (r.problem) problem(r.problem);
            else if (intlKind(spec) === "unknown") problem(unknownSubpath(spec));
            else if (intlKind(spec) === "hooks") {
              if (!s.exportClause) problem(`\`export *\` from «${spec}»: it is not known which of its names pass through, so their use is not followed (re-export the name itself: \`export { useTranslations } from "${spec}"\`)`);
              else if (ts.isNamespaceExport(s.exportClause)) mod.exports.set(s.exportClause.name.text, { pkg: spec, name: "*" });
              else for (const el of s.exportClause.elements) if (!el.isTypeOnly) mod.exports.set(el.name.text, { pkg: spec, name: (el.propertyName ?? el.name).text });
            }
            continue;
          }
          if (!s.exportClause) mod.stars.push(r.file);
          else if (ts.isNamespaceExport(s.exportClause)) mod.exports.set(s.exportClause.name.text, { from: r.file, name: "*" });
          else for (const el of s.exportClause.elements) if (!el.isTypeOnly) mod.exports.set(el.name.text, { from: r.file, name: (el.propertyName ?? el.name).text });
        } else if (s.exportClause && ts.isNamedExports(s.exportClause)) {
          for (const el of s.exportClause.elements) if (!el.isTypeOnly) mod.exports.set(el.name.text, { local: (el.propertyName ?? el.name).text });
        }
        continue;
      }
      if (ts.isExportAssignment(s)) {
        addDecl(["default"], s.expression, false, runsAtLoad(s.expression));
        mod.exports.set("default", { local: "default" });
        continue;
      }
      if (ts.isTypeAliasDeclaration(s) || ts.isInterfaceDeclaration(s)) continue;
      if (ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) {
        const isDefault = hasModifier(s, ts.SyntaxKind.DefaultKeyword);
        const name = s.name?.text ?? "default";
        addDecl(isDefault && s.name ? [name, "default"] : [name], s);
        if (hasModifier(s, ts.SyntaxKind.ExportKeyword)) mod.exports.set(isDefault ? "default" : name, { local: name });
        continue;
      }
      if (ts.isVariableStatement(s)) {
        const exported = hasModifier(s, ts.SyntaxKind.ExportKeyword);
        for (const v of s.declarationList.declarations) {
          const names: string[] = [];
          const collect = (b: ts.BindingName) => {
            if (ts.isIdentifier(b)) names.push(b.text);
            else for (const el of b.elements) if (ts.isBindingElement(el)) collect(el.name);
          };
          collect(v.name);
          addDecl(names, v, false, runsAtLoad(v.initializer));
          if (exported) for (const n of names) mod.exports.set(n, { local: n });
        }
        continue;
      }
      if (ts.isEnumDeclaration(s)) {
        addDecl([s.name.text], s);
        if (hasModifier(s, ts.SyntaxKind.ExportKeyword)) mod.exports.set(s.name.text, { local: s.name.text });
        continue;
      }
      addDecl([], s, true);
    }
    /* Problems from imports and bare imports are attributed to a dummy declaration that runs with the module. */
    if (importProblems.length || sideEffects.size) {
      const d = addDecl([], null, true);
      d.problems.push(...importProblems);
      for (const f of sideEffects) d.sideEffects.add(f);
    }
    return mod;
  }

  /** Everything a client rendered starting from `entry` (a route file) may read. */
  function analyse(entry: string): Analysis {
    const needs = new Map<string, Set<string>>();
    const read = new Map<string, Set<string>>();
    const imported = new Map<string, Set<string>>();
    const problems: Problem[] = [];
    const seen = new Set<string>();
    const touched = new Set<string>();

    /* A mention of an import in client mode: is it a translation hook or a namespace from the messages file? */
    const noteSite = (mod: Module, s: Site) => {
      const b = mod.imports.get(s.local);
      if (!b) return;
      const at = `${shortFile(mod.file)}:${s.line}`;
      const problem = (message: string) => problems.push({ file: shortFile(mod.file), line: s.line, message });
      const record = (into: Map<string, Set<string>>, ns: string) => {
        for (const m of [needs, into]) m.set(ns, (m.get(ns) ?? new Set()).add(at));
      };

      let leaf: Binding | null;
      if (b.name === "*" && b.file && !isMessagesFile(b.file)) {
        if (s.member === undefined) {
          if (exportsIntlHooks(b.file)) problem(`a local module that re-exports the translation package is used as a block (\`${s.local}\`) instead of a named member: what is read from it is not followed`);
          return;
        }
        leaf = exportLeaf(b.file, s.member, new Set());
      } else {
        leaf = bindingLeaf(b, new Set());
      }
      if (!leaf) return;

      if (leaf.file !== null) {
        if (!isMessagesFile(leaf.file)) return;
        if (leaf.name === "default" || leaf.name === "*") problem("import of the whole messages file in a client component");
        else if (host.namespaces.has(leaf.name)) record(imported, leaf.name);
        else problem(`namespace not found in messages: «${leaf.name}»`);
        return;
      }
      if (intlKind(leaf.spec) !== "hooks") return;
      if (leaf.name === "useTranslations") {
        const arg = s.call;
        if (!arg) problem("`useTranslations` is used as a value, not as a direct call");
        else if (arg.kind === "none") problem("`useTranslations()` without a namespace: dotted keys cannot be resolved statically");
        else if (arg.kind === "other") problem("`useTranslations(…)` with a non-literal argument: the namespace cannot be resolved statically");
        else {
          const ns = arg.text.split(".")[0];
          if (host.namespaces.has(ns)) record(read, ns);
          else problem(`namespace not found in messages: «${arg.text}»`);
        }
      } else if (UNRESOLVABLE_READERS.has(leaf.name)) {
        problem(`\`${leaf.name}\` reads messages without a specific namespace`);
      } else if (leaf.name === "*" || leaf.name === "default") {
        problem(`import of \`${leaf.spec}\` as a namespace import is not analysed`);
      }
    };

    const visitDecl = (mod: Module, d: Decl, mode: "server" | "client") => {
      const eff = mod.isClient ? "client" : mode;
      const key = `${eff}|${mod.file}|${d.id}`;
      if (seen.has(key)) return;
      seen.add(key);
      if (eff === "client") {
        for (const s of d.sites) noteSite(mod, s);
        for (const p of d.problems) problems.push({ file: shortFile(mod.file), line: p.line, message: p.message });
      }
      for (const ref of d.refs) {
        const local = mod.byName.get(ref);
        if (local) {
          for (const l of local) visitDecl(mod, l, eff);
          continue;
        }
        const b = mod.imports.get(ref);
        if (b?.file) visitExport(b.file, b.name, eff);
      }
      for (const f of d.dynamic) visitAll(f, eff);
      for (const f of d.sideEffects) runForEffect(load(f), eff);
    };

    /* A module loaded for its effect (`import "./register"`): its whole top runs, the expressions and whatever constants are evaluated at their start. */
    const runForEffect = (mod: Module, mode: "server" | "client") => {
      touch(mod, mode);
      const eff = mod.isClient ? "client" : mode;
      for (const d of mod.decls) if (d.eager) visitDecl(mod, d, eff);
    };

    const touch = (mod: Module, mode: "server" | "client") => {
      const eff = mod.isClient ? "client" : mode;
      const key = `${eff}|${mod.file}`;
      if (touched.has(key)) return;
      touched.add(key);
      for (const d of mod.decls) if (d.always) visitDecl(mod, d, eff);
    };

    function visitAll(file: string, mode: "server" | "client") {
      if (file.endsWith(".json")) return;
      const mod = load(file);
      touch(mod, mode);
      for (const d of mod.decls) visitDecl(mod, d, mode);
    }

    function visitExport(file: string, name: string, mode: "server" | "client", trail = new Set<string>()) {
      if (file.endsWith(".json")) return;
      const mod = load(file);
      touch(mod, mode);
      if (name === "*") return visitAll(file, mode);
      const key = `${file}#${name}`;
      if (trail.has(key)) return;
      trail.add(key);
      const e = mod.exports.get(name);
      if (e && "local" in e) {
        const decls = mod.byName.get(e.local);
        if (decls) for (const d of decls) visitDecl(mod, d, mode);
        else {
          const b = mod.imports.get(e.local);
          if (b?.file) visitExport(b.file, b.name, mode, trail);
        }
      } else if (e && "from" in e) {
        visitExport(e.from, e.name, mode, trail);
      } else if (!e) {
        for (const star of mod.stars) visitExport(star, name, mode, trail);
      }
    }

    const entryMod = load(entry);
    visitAll(entry, entryMod.isClient ? "client" : "server");
    return { needs, read, imported, problems };
  }

  const shortFile = (f: string) => (f.startsWith(`${host.srcRoot}/`) ? `src/${f.slice(host.srcRoot.length + 1)}` : f);
  return { analyse };
}

function dirname(p: string) {
  const i = p.lastIndexOf("/");
  return i <= 0 ? "/" : p.slice(0, i);
}

function normalize(p: string) {
  const out: string[] = [];
  for (const part of p.split("/")) {
    if (part === "." || part === "") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return `/${out.join("/")}`;
}
