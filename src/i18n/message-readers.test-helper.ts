import ts from "typescript";

/* ماسح قراءات الرسائل — عدّة اختبار `segment-messages.test.ts`، لا يدخل حزمة التطبيق.

   السؤال: انطلاقًا من ملف مسار (`page` · `layout` · `template` · `default` · `loading` · `error` · `not-found`
   · `global-error`)، أيّ فضاءات أسماء (`Namespace`) من `messages/` قد يقرؤها مكوّن عميل يُرسَم على هذا المسار؟ تلك
   وحدها يجب أن تصل المتصفّح.

   **الطريقة: أقرب ما يمكن إلى ما يُرسم فعلًا، لا ما يُستورَد فقط.** الوحدة لا تُؤخذ كلُّها: تُقسَّم إلى
   تصريحاتها العليا (دالّة · ثابت · صنف)، ويُتتبَّع كل تصريح بما يذكره من أسماء، فمن `kit.tsx` يُبلغ فقط ما
   ذكره المستورِد (`PrimaryButton` لا يجرّ `SiteFooter`). والحدّ بين الخادم والعميل:
   - ملف بتوجيه `"use client"` يبدأ منه وضع العميل لكل ما يُبلغ منه؛
   - ملف بلا توجيه يرثه من مستورِده: خادم إن استورده خادم، وعميل إن استورده عميل (قد يُرسم في الطرفين فيُحلَّل بالوضعين)؛
   - وضع الخادم لا يقرأ من المزوّد شيئًا (`useTranslations` هناك تقرأ إعداد الطلب)، فلا تُسجَّل قراءاته.
   - الاستيراد الديناميكي (`import()` · `require()` · `next/dynamic` · `lazy`) يُحسب مبلَغًا منه بكل صادراته؛
     والاستيراد بلا ارتباط (`import "./register"`) يُنفَّذ ما في أعلى وحدته وحده (ما يذكره من أسماء)، لا صادراتها.

   **الأشكال التي تُتبَع:** `useTranslations("Ns")` و`useTranslations("Ns.Sub")` (حرفي أو قالب بلا بدائل)
   من `next-intl` أو `use-intl` أو `use-intl/react`، ولو باسم مستعار، ولو مرّت بوحدة محلية تعيد تصديرها بالاسم
   (`export { useTranslations [as x] } from "next-intl"` أو استيرادها وتصديرها، عبر أي عدد من الوحدات
   و`export *` المحلية وعضو من استيراد شامل محلي `hooks.useTranslations(…)`)، وفضاء يُستورَد بالاسم من ملف الرسائل
   (ولو أعادت وحدة محلية تصديره). **الأمر يتبع النداء لا التصدير:** الإعادة تُحَلّ عند مواضع النداء.

   **كل ما لا يُحسم سكونيًّا يُبلَّغ مشكلةً** (ملف وسطر) لا يُتخطّى: `useTranslations()` بلا اسم أو باسم غير حرفي
   (ومنه كل دالّة أو خطّاف يغلّفها ويستقبل الفضاء معاملًا: يُبلَّغ داخل الغلاف)، `useMessages` و`useExtracted`
   و`createTranslator`، استيراد ملف الرسائل كلّه، استيراد `next-intl` بالاسم الشامل (`* as` · `import x = require`)
   وتصديره (`export * as`)، تمرير `useTranslations` قيمةً (`const f = useTranslations` · `export default`)،
   `export *` من حزمة الترجمة (لا يُعرف أيّ أسمائها يمرّ)، استعمال وحدة محلية تعيد تصدير الخطّاف ككتلة
   (`hooks[…]` · تفكيك) بدل عضو مسمّى، `import()` و`require()` بمحدِّد غير حرفي أو لحزمة الترجمة،
   ومسار فرعي من `next-intl` أو `use-intl` ليس في القوائم أدناه (يُراجَع ثم يُضاف إلى إحداها). المسارات الفرعية
   التي لا تقرأ من المزوّد العميل (`next-intl/server` · `/navigation` · `/routing`…) تُهمَل كما كانت، في الوضعين.
   الشكل المعتمد في `src/` هو `useTranslations("Ns")` و`useTranslations("Ns.Sub")` من `next-intl`. */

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
  /** فضاء الأسماء → مواضع القراءة (`ملف:سطر`): `read` و`imported` معًا. */
  needs: Map<string, Set<string>>;
  /** منها ما يُقرأ بـ`useTranslations` (مزوّد يحمل الفضاء). */
  read: Map<string, Set<string>>;
  /** ومنها ما يُستورَد بالاسم من ملف الرسائل (مزوّد يبنيه الملف بنفسه كـ`global-error-content`). */
  imported: Map<string, Set<string>>;
  problems: Problem[];
};

/** ارتباط استيراد أو طرف سلسلة إعادة تصدير: حزمة (`file` فارغ) أو ملف. */
type Binding = { spec: string; file: string | null; name: string };
/** حجّة النداء الأولى: لا شيء · نصّ حرفي · أي شيء آخر. */
type Arg = { kind: "none" } | { kind: "literal"; text: string } | { kind: "other" };
/** ذكر لاسم مستورَد (نداءً أو قيمةً أو عضوًا `ns.member`): يُحسم عند التحليل لا عند القراءة، فالوحدات تُحمَّل كسولًا. */
type Site = { local: string; member?: string; line: number; call: Arg | null };
type Decl = {
  id: number;
  names: string[];
  refs: Set<string>;
  dynamic: Set<string>;
  /** وحدات يُنفَّذ أعلاها فقط (`import "./register"`). */
  sideEffects: Set<string>;
  sites: Site[];
  problems: { message: string; line: number }[];
  /** تصريح بلا اسم (تعبير على مستوى الوحدة): يُنفَّذ بمجرّد استيراد الوحدة. */
  always: boolean;
  /** ثابت أو تصدير افتراضي يُحسب مبدؤه عند تحميل الوحدة (ليس دالّة ولا صنفًا): يُتبَع حين تُحمَّل الوحدة لأثرها وحده. */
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
/* تقرأ الرسائل بلا فضاء أسماء محدَّد، فلا يُعرف ما يحتاجه من يستعملها. */
const UNRESOLVABLE_READERS = new Set(["useMessages", "useExtracted", "_useExtracted", "createTranslator"]);
/* مسارات حزمتَي الترجمة وما تصدّره (من `exports` في `package.json` لكلٍّ منهما):
   - `hooks`: تصدّر خطّافات تقرأ المزوّد العميل (`useTranslations`…): تُحلَّل بأسمائها.
   - `inert`: لا تقرأ منه شيئًا (إعداد الخادم · الملاحة · التوجيه · الإضافة · تنسيق رسالة بين يديك)؛ تُهمَل.
   - أيّ مسار فرعي آخر `unknown`: يُبلَّغ حتى يُراجَع ويُضاف إلى إحدى القائمتين. */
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

const unknownSubpath = (spec: string) => `مسار فرعي غير معروف «${spec}» من حزمة الترجمة: لا يُعرف أيقرأ الرسائل (راجع صادراته ثم أضفه إلى قوائم الماسح)`;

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

  const isMessagesFile = (f: string) => f.startsWith(`${host.messagesRoot}/`);

  /* الطرف الذي ينتهي إليه اسم مستورَد بعد اتّباع إعادات التصدير: حزمة أو ملف الرسائل، و`null` إن انتهى إلى تصريح محلي
     (ذاك يحلّله الماسح بنفسه). يعمل عند التحليل لا عند القراءة: تحميل وحدة من داخل قراءة أخرى يدور في الدورات. */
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

  /** هل تصل وحدةٌ محلية خطّافَ الترجمة بأي صادر لها؟ (لاستعمالها ككتلة بلا عضو مسمّى). */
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

    /* الاستيرادات أولًا: الأسماء المحلية لازمة لتحليل التصريحات. */
    const importProblems: { message: string; line: number }[] = [];
    const sideEffects = new Set<string>();
    /* حزمة بلا ملف: مسار فرعي مجهول من حزمة الترجمة يُبلَّغ، وغيره لا يعنينا. */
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

    /* يجمع الأسماء التي يذكرها التصريح ومواضع ذكر المستورَد والمشكلات. الأنواع لا تُنفَّذ فلا تُحسب. */
    function analyseNode(root: ts.Node, d: Decl) {
      /* وجهة `import()` و`require()`: ملف محلي يُبلَغ بكل صادراته، وحزمة الترجمة وملف الرسائل لا يُحلَّلان هنا. */
      const dynamicTarget = (spec: string, form: string, line: number) => {
        const r = resolveSpec(file, spec);
        if (r.file && isMessagesFile(r.file)) d.problems.push({ message: `${form} لملف الرسائل كلّه في مكوّن عميل`, line });
        else if (r.file) d.dynamic.add(r.file);
        else if (r.problem) d.problems.push({ message: r.problem, line });
        else if (intlKind(spec) === "hooks") d.problems.push({ message: `${form} لـ«${spec}»: ما يُقرأ منها لا يُحسم سكونيًّا`, line });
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
          else d.problems.push({ message: "`import()` بمحدِّد غير حرفي: لا يُعرف ما يُحمَّل", line: lineOf(n) });
          return;
        }
        if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "require" && !mod.imports.has("require")) {
          const arg = n.arguments[0];
          if (arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))) dynamicTarget(arg.text, "`require()`", lineOf(n));
          else d.problems.push({ message: "`require()` بمحدِّد غير حرفي: لا يُعرف ما يُحمَّل", line: lineOf(n) });
          return;
        }
        if (ts.isCallExpression(n)) {
          /* منادى مستورَد (`f(…)` أو `ns.f(…)`): يُحسم أهو خطّاف الترجمة بعد اتّباع إعادات التصدير، فلا يُقرَّر هنا. */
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
              if (!s.exportClause) problem(`\`export *\` من «${spec}»: لا يُعرف أيّ أسمائها يمرّ، فاستعمالها لا يُتتبَّع (أعد تصدير الاسم نفسه: \`export { useTranslations } from "${spec}"\`)`);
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
    /* مشكلات الاستيراد والاستيراد بلا ارتباط تُنسب لتصريح وهمي يُنفَّذ مع الوحدة. */
    if (importProblems.length || sideEffects.size) {
      const d = addDecl([], null, true);
      d.problems.push(...importProblems);
      for (const f of sideEffects) d.sideEffects.add(f);
    }
    return mod;
  }

  /** كل ما قد يقرؤه عميلٌ يُرسَم انطلاقًا من `entry` (ملف مسار). */
  function analyse(entry: string): Analysis {
    const needs = new Map<string, Set<string>>();
    const read = new Map<string, Set<string>>();
    const imported = new Map<string, Set<string>>();
    const problems: Problem[] = [];
    const seen = new Set<string>();
    const touched = new Set<string>();

    /* ذكر مستورَد في وضع العميل: أخطّاف ترجمة هو أم فضاء من ملف الرسائل؟ */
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
          if (exportsIntlHooks(b.file)) problem(`وحدة محلية تعيد تصدير حزمة الترجمة تُستعمل ككتلة (\`${s.local}\`) لا بعضو مسمّى: ما يُقرأ منها لا يُتتبَّع`);
          return;
        }
        leaf = exportLeaf(b.file, s.member, new Set());
      } else {
        leaf = bindingLeaf(b, new Set());
      }
      if (!leaf) return;

      if (leaf.file !== null) {
        if (!isMessagesFile(leaf.file)) return;
        if (leaf.name === "default" || leaf.name === "*") problem("استيراد ملف الرسائل كلّه في مكوّن عميل");
        else if (host.namespaces.has(leaf.name)) record(imported, leaf.name);
        else problem(`فضاء أسماء غير موجود في messages: «${leaf.name}»`);
        return;
      }
      if (intlKind(leaf.spec) !== "hooks") return;
      if (leaf.name === "useTranslations") {
        const arg = s.call;
        if (!arg) problem("`useTranslations` تُستعمل قيمةً لا نداءً مباشرًا");
        else if (arg.kind === "none") problem("`useTranslations()` بلا فضاء أسماء: المفاتيح المنقوطة لا تُحسم سكونيًّا");
        else if (arg.kind === "other") problem("`useTranslations(…)` بحجّة غير حرفية: فضاء الأسماء لا يُحسم سكونيًّا");
        else {
          const ns = arg.text.split(".")[0];
          if (host.namespaces.has(ns)) record(read, ns);
          else problem(`فضاء أسماء غير موجود في messages: «${arg.text}»`);
        }
      } else if (UNRESOLVABLE_READERS.has(leaf.name)) {
        problem(`\`${leaf.name}\` تقرأ الرسائل بلا فضاء أسماء محدَّد`);
      } else if (leaf.name === "*" || leaf.name === "default") {
        problem(`استيراد \`${leaf.spec}\` بالاسم الشامل لا يُحلَّل`);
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

    /* وحدة تُحمَّل لأثرها (`import "./register"`): يُنفَّذ أعلاها كلّه — التعبيرات وما يُحسب مبدؤه من الثوابت. */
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
