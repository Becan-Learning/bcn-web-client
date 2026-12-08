/* أين يذهب التركيز حين يزول ما كان عليه ولا مكان آخر يخصّه، فلا يسقط إلى `body`. الآلية واحدة (أول عنصر موجود من قائمة)، والترتيبان
   مختلفان عمدًا (`docs/STATE.md`):

   - **بعد لوح** (`AFTER_PANEL`): لوح المحادثة يُطوى (بـ«كمّل» فيه، أو فُتح وحده ثم أُغلق)، أو التكبير يُغلق والسلايدات زالت تحته:
     إلى «اسأل» أولًا، فهو باب اللوح ومنه يعود الطالب إليه؛ وإلا (معطّل) «وقّف».
   - **بعد زرّ عابر في الشريط** (`AFTER_TRANSIENT`): «ارجع لمكانك» أو «أعد الموضوع» زال وهو على التركيز: إلى أقرب زرّ ثابت في الشريط
     نفسه، «وقّف» في المنتصف ثم «اسأل» ثم «السلايدات». */

export const AFTER_PANEL = ['[data-tool="ask"]:not(:disabled)', "[data-session-pause]"] as const;
export const AFTER_TRANSIENT = ["[data-session-pause]", '[data-tool="ask"]:not(:disabled)', '[data-tool="slides"]'] as const;

/** يركّز أول عنصر يطابق القائمة بترتيبها داخل `root`؛ false إن لم يوجد شيء (أو لا جذر) */
export function focusFirst(selectors: readonly string[], root: ParentNode | null = document): boolean {
  const target = selectors.map((selector) => root?.querySelector<HTMLElement>(selector)).find((element) => element);
  target?.focus();
  return target !== undefined;
}

/** التركيز إلى «اسأل»، وإلا «وقّف»: حين يزول لوح كان عليه التركيز */
export function focusAskOrPause() {
  focusFirst(AFTER_PANEL);
}
