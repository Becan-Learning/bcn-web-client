import ts from "typescript";

/* ماسح قراءات الرسائل — عدّة اختبار `segment-messages.test.ts`، لا يدخل حزمة التطبيق.

   السؤال: انطلاقًا من ملف مسار (`page` · `layout` · `loading` · `error` · `not-found`)، أيّ فضاءات أسماء
   (`Namespace`) من `messages/` قد يقرؤها مكوّن عميل يُرسَم على هذا المسار؟ تلك وحدها يجب أن تصل المتصفّح.

   **الطريقة: أقرب ما يمكن إلى ما يُرسم فعلًا، لا ما يُستورَد فقط.** الوحدة لا تُؤخذ كلُّها: تُقسَّم إلى
   تصريحاتها العليا (دالّة · ثابت · صنف)، ويُتتبَّع كل تصريح بما يذكره من أسماء، فمن `kit.tsx` يُبلغ فقط ما
   ذكره المستورِد (`PrimaryButton` لا يجرّ `SiteFooter`). والحدّ بين الخادم والعميل:
   - ملف بتوجيه `"use client"` يبدأ منه وضع العميل لكل ما يُبلغ منه؛
   - ملف بلا توجيه يرثه من مستورِده: خادم إن استورده خادم، وعميل إن استورده عميل (قد يُرسم في الطرفين فيُحلَّل بالوضعين)؛
   - وضع الخادم لا يقرأ من المزوّد شيئًا (`useTranslations` هناك تقرأ إعداد الطلب)، فلا تُسجَّل قراءاته.
   - الاستيراد الديناميكي (`import()` · `next/dynamic` · `lazy`) يُحسب مبلَغًا منه بكل صادراته.

   **كل ما لا يُحسم سكونيًّا يُبلَّغ مشكلةً** لا يُتخطّى: `useTranslations()` بلا اسم أو باسم غير حرفي،
   `useMessages` و`useExtracted` و`createTranslator`، استيراد ملف الرسائل كله، استيراد `next-intl` بالاسم
   المستعار الشامل (`* as`)، تمرير `useTranslations` قيمةً، و`import()` بمحدِّد غير حرفي. الشكل المعتمد
   في `src/` هو `useTranslations("Ns")` و`useTranslations("Ns.Sub")` فقط. */

export type Host = {
  /** نصّ الملف، أو `null` إن لم يوجد. */
  read(file: string): string | null;
  /** جذر `src` المطلق (لحلّ `@/…`). */
  srcRoot: string;
  /** جذر مجلّد `messages` المطلق. */
  messagesRoot: string;
  /** فضاءات الأسماء الموجودة فعلًا (مفاتيح الجذر في `messages/ar.json`). */
  namespaces: ReadonlySet<string>;
};

export type Problem = { file: string; line: number; message: string };
export type Analysis = {
  /** فضاء الأسماء → مواضع القراءة (`ملف:سطر`). */
  needs: Map<string, Set<string>>;
  problems: Problem[];
};

type Binding = { spec: string; file: string | null; name: string };
type Decl = {
  id: number;
  names: string[];
  refs: Set<string>;
  dynamic: Set<string>;
  readers: { ns: string; line: number }[];
  problems: { message: string; line: number }[];
  /** تصريح بلا اسم (تعبير على مستوى الوحدة): يُنفَّذ بمجرّد استيراد الوحدة. */
  always: boolean;
};
type Module = {
  file: string;
  isClient: boolean;
  decls: Decl[];
  byName: Map<string, Decl[]>;
  imports: Map<string, Binding>;
  exports: Map<string, { local: string } | { from: string; name: string }>;
  stars: string[];
};

const EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs"];
const ASSET = /\.(css|svg|png|jpe?g|webp|avif|ico|woff2?|ttf|mp3|pdf)$/;
/* تقرأ الرسائل بلا فضاء أسماء محدَّد، فلا يُعرف ما يحتاجه من يستعملها. */
const UNRESOLVABLE_READERS = new Set(["useMessages", "useExtracted", "createTranslator"]);
const INTL_PACKAGES = new Set(["next-intl", "use-intl"]);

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
    return { file: null, problem: `تعذّر حلّ الاستيراد «${spec}»` };
  }

  function load(file: string): Module {
    const cached = modules.get(file);
    if (cached) return cached;
    const text = host.read(file) ?? "";
    const mod = parse(file, text);
    modules.set(file, mod);
    return mod;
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

    /* الاستيرادات أولًا: الأسماء المحلية لازمة لتحليل التصريحات. */
    const importProblems: { message: string; line: number }[] = [];
    for (const s of sf.statements) {
      if (!ts.isImportDeclaration(s) || !s.importClause || s.importClause.isTypeOnly) continue;
      const spec = (s.moduleSpecifier as ts.StringLiteral).text;
      const r = resolveSpec(file, spec);
      if (r.problem) importProblems.push({ message: r.problem, line: lineOf(s) });
      const add = (local: string, name: string) => mod.imports.set(local, { spec, file: r.file, name });
      if (s.importClause.name) add(s.importClause.name.text, "default");
      const nb = s.importClause.namedBindings;
      if (nb && ts.isNamespaceImport(nb)) add(nb.name.text, "*");
      if (nb && ts.isNamedImports(nb)) {
        for (const el of nb.elements) if (!el.isTypeOnly) add(el.name.text, (el.propertyName ?? el.name).text);
      }
    }

    let nextId = 0;
    const addDecl = (names: string[], node: ts.Node | null, always = false): Decl => {
      const d: Decl = { id: nextId++, names, refs: new Set(), dynamic: new Set(), readers: [], problems: [], always };
      if (node) analyseNode(node, d);
      mod.decls.push(d);
      for (const n of names) mod.byName.set(n, [...(mod.byName.get(n) ?? []), d]);
      return d;
    };

    /* يجمع الأسماء التي يذكرها التصريح ومواضع القراءة والمشكلات. الأنواع لا تُنفَّذ فلا تُحسب. */
    function analyseNode(root: ts.Node, d: Decl) {
      const visit = (n: ts.Node): void => {
        if (ts.isTypeNode(n) && !ts.isExpressionWithTypeArguments(n)) return;
        if (ts.isTypeAliasDeclaration(n) || ts.isInterfaceDeclaration(n)) return;
        if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) {
          const arg = n.arguments[0];
          if (arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))) {
            const r = resolveSpec(file, arg.text);
            if (r.file) d.dynamic.add(r.file);
            else if (r.problem) d.problems.push({ message: r.problem, line: lineOf(n) });
          } else {
            d.problems.push({ message: "`import()` بمحدِّد غير حرفي: لا يُعرف ما يُحمَّل", line: lineOf(n) });
          }
          return;
        }
        if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
          const b = mod.imports.get(n.expression.text);
          if (b && INTL_PACKAGES.has(b.spec) && b.name === "useTranslations") {
            const arg = n.arguments[0];
            if (!arg) {
              d.problems.push({ message: "`useTranslations()` بلا فضاء أسماء: المفاتيح المنقوطة لا تُحسم سكونيًّا", line: lineOf(n) });
            } else if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) {
              const ns = arg.text.split(".")[0];
              if (host.namespaces.has(ns)) d.readers.push({ ns, line: lineOf(n) });
              else d.problems.push({ message: `فضاء أسماء غير موجود في messages: «${arg.text}»`, line: lineOf(n) });
            } else {
              d.problems.push({ message: "`useTranslations(…)` بحجّة غير حرفية: فضاء الأسماء لا يُحسم سكونيًّا", line: lineOf(n) });
            }
            n.arguments.forEach((a) => visit(a));
            return;
          }
        }
        if (ts.isIdentifier(n)) {
          d.refs.add(n.text);
          const b = mod.imports.get(n.text);
          if (b) bindingProblems(b, n, d);
          return;
        }
        if (ts.isPropertyAccessExpression(n)) return void visit(n.expression);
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
      /* `useTranslations` تُسمح في موضع المنادى وحده، ويُعالج `visit` النداء قبل بلوغ المعرّف؛ فأيّ معرّف
         منها يبلغ هنا هو استعمال بغير النداء. */
      const bindingProblems = (b: Binding, n: ts.Identifier, decl: Decl) => {
        if (INTL_PACKAGES.has(b.spec)) {
          if (b.name === "useTranslations") decl.problems.push({ message: "`useTranslations` تُستعمل قيمةً لا نداءً مباشرًا", line: lineOf(n) });
          else if (UNRESOLVABLE_READERS.has(b.name)) decl.problems.push({ message: `\`${b.name}\` تقرأ الرسائل بلا فضاء أسماء محدَّد`, line: lineOf(n) });
          else if (b.name === "*" || b.name === "default") decl.problems.push({ message: `استيراد \`${b.spec}\` بالاسم الشامل لا يُحلَّل`, line: lineOf(n) });
          return;
        }
        if (b.file?.startsWith(`${host.messagesRoot}/`)) {
          if (b.name === "default" || b.name === "*") decl.problems.push({ message: "استيراد ملف الرسائل كلّه في مكوّن عميل", line: lineOf(n) });
          else if (host.namespaces.has(b.name)) decl.readers.push({ ns: b.name, line: lineOf(n) });
          else decl.problems.push({ message: `فضاء أسماء غير موجود في messages: «${b.name}»`, line: lineOf(n) });
        }
      };
      visit(root);
    }

    const hasModifier = (n: ts.Node, kind: ts.SyntaxKind) => ts.canHaveModifiers(n) && !!ts.getModifiers(n)?.some((m) => m.kind === kind);

    for (const s of sf.statements) {
      if (ts.isImportDeclaration(s)) continue;
      if (ts.isExportDeclaration(s)) {
        if (s.isTypeOnly) continue;
        if (s.moduleSpecifier) {
          const r = resolveSpec(file, (s.moduleSpecifier as ts.StringLiteral).text);
          if (!r.file) {
            if (r.problem) addDecl([], null, true).problems.push({ message: r.problem, line: lineOf(s) });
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
        addDecl(["default"], s.expression);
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
          addDecl(names, v);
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
    /* مشكلات الاستيراد تُنسب لتصريح وهمي يُنفَّذ مع الوحدة. */
    if (importProblems.length) {
      addDecl([], null, true).problems.push(...importProblems);
    }
    return mod;
  }

  /** كل ما قد يقرؤه عميلٌ يُرسَم انطلاقًا من `entry` (ملف مسار). */
  function analyse(entry: string): Analysis {
    const needs = new Map<string, Set<string>>();
    const problems: Problem[] = [];
    const seen = new Set<string>();
    const touched = new Set<string>();

    const visitDecl = (mod: Module, d: Decl, mode: "server" | "client") => {
      const eff = mod.isClient ? "client" : mode;
      const key = `${eff}|${mod.file}|${d.id}`;
      if (seen.has(key)) return;
      seen.add(key);
      if (eff === "client") {
        for (const r of d.readers) {
          const where = `${shortFile(mod.file)}:${r.line}`;
          needs.set(r.ns, (needs.get(r.ns) ?? new Set()).add(where));
        }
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
      } else if (e) {
        visitExport(e.from, e.name, mode, trail);
      } else {
        for (const star of mod.stars) visitExport(star, name, mode, trail);
      }
    }

    const entryMod = load(entry);
    visitAll(entry, entryMod.isClient ? "client" : "server");
    return { needs, problems };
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
