import { useSyncExternalStore } from "react";

/* أيّ ترتيب لشاشة الحصة يُرسم: قرار واحد للشاشة كلها، وكل جزء يأخذه ويرتّب نفسه به (`session-layout.tsx`).
   - `compact`: دون 64rem عرضًا، أو أي شاشة رأسية (التابلت رأسيًا): المسرح في عمود واحد وكل تحكّم في الشريط السفلي، والفهرس
     والمحادثة ورقتان من الأسفل. على التابلت الرأسي العمود نفسه أعرض في وسط الشاشة.
   - `wide`: من 64rem وأفقيًا (التابلت أفقيًا فما فوقه): الشريط العلوي بمعلوماته، وعمود الفهرس الثابت، والمسرح بنسبة المحرّك،
     وعمود السلايدات أو المحادثة. من 64rem يتّسع العرض لعمود المسرح (من الارتفاع) وعمود جانبي لا ينزل عن 20rem.
   - `board`: السبورة بملء الشاشة: الجوال مقلوبًا أفقيًا (قصير ودون 70rem)، أو بزرّ ملء الشاشة على المسرح (`Playing`).
   استعلاما `compact` و`wide` نفساهما متغيّرا CSS في `globals.css` (`compact:` و`wide:`)، فما يُقرَّر هنا يطابق ما يُرسم. الحصة لا
   تُرسم إلا بعد ضغطة الطالب على الجهاز، فلقطة الخادم لا تُرى في الحصة؛ هي «compact» لأن التصميم يبدأ منه. */

export type Arrangement = "compact" | "wide" | "board";

/** نقاط التوقّف كلها في مكان واحد، بصيغة المدى التي يكتب بها Tailwind 4 متغيّراته: ما يقرّره JS يطابق ما ترسمه الأصناف عند أي
    عرض، ولو كسريًّا بالتكبير. */
const MEDIA = {
  /** `wide:` في CSS؛ وما سواه `compact:` */
  wide: "(width >= 64rem) and (orientation: landscape)",
  /** جوال مقلوب أفقيًا: قصير ودون 70rem (لا تابلت ولا حاسوب) */
  landscapePhone: "(orientation: landscape) and (height < 30rem) and (width < 70rem)",
} as const;

function current(): Arrangement {
  if (window.matchMedia(MEDIA.landscapePhone).matches) return "board";
  return window.matchMedia(MEDIA.wide).matches ? "wide" : "compact";
}

function subscribe(notify: () => void) {
  const queries = [MEDIA.landscapePhone, MEDIA.wide].map((query) => window.matchMedia(query));
  for (const query of queries) query.addEventListener("change", notify);
  return () => {
    for (const query of queries) query.removeEventListener("change", notify);
  };
}

/** ترتيب الشاشة من مقاسها وحده؛ السبورة بزرّها يضيفها `Playing` */
export function useArrangement(): Arrangement {
  return useSyncExternalStore(subscribe, current, () => "compact");
}
