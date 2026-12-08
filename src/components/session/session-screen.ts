import type { ReactNode, RefObject } from "react";
import type { Lang, SessionSnapshot } from "@becan/player";
import type { ProgressFeed } from "@/lib/session/screen-snapshot";
import type { SlidePage } from "@/lib/session/slides";
import type { ControlsProps } from "./session-controls";
import type { OutlineActions } from "./session-outline";
import type { SlidesExplain } from "./slides-pdf";
import type { StageHandle } from "./stage-frame";
import type { Phase } from "./top-bar";
import type { LessonTopicsState, OutlineSource } from "./use-lesson-topics";
import type { Arrangement } from "./use-session-layout";

/* ما تعرضه شاشة الحصة الجارية، مشتقًّا مرة واحدة في `Playing` (`session-view.tsx`): الحالة والأفعال كلها هنا، و`SessionLayout`
   يرتّبها ولا يقرّر شيئًا من منطق الحصة. المراجع إلى عناصر الصفحة خارج النموذج (`LayoutProps`): النموذج يُقرأ أثناء الرسم
   والمراجع لا تُقرأ فيه. */

export type LayoutProps = {
  screen: SessionScreen;
  /** جذر الشاشة: تُبحث فيه مراسي جولة أول حصة */
  view: RefObject<HTMLElement | null>;
  /** لوح المحادثة: يأخذ التركيز حين يُفتح من «اسأل» وصندوق الكتابة معطّل */
  chatPanel: RefObject<HTMLElement | null>;
};

export type SessionScreen = {
  /** ترتيب الشاشة الآن (`useArrangement`، والسبورة بزرّها) */
  arrangement: Arrangement;
  courseName: string;
  chapterNo: number;
  /** null قبل أول لقطة */
  snapshot: SessionSnapshot | null;
  /** لغة الشرح: المسرح والعناوين والنصّ المنطوق محتوى بلغتها */
  lang: Lang;
  phase: Phase;
  /** موضع الطالب («الدرس 1 · الموضوع 2 من 3») وعنوان الموضوع، `h1` الشاشة */
  heading: { kicker: string; title: string };
  /** الجملة المنطوقة الآن */
  caption: string;
  stage: StageHandle;
  progress: ProgressFeed;
  /** الباقي من الحصة بالثواني؛ null بعد نهايتها */
  secondsLeft: number | null;
  /** انتهت الحصة (وقت أو خمول): الخروج يترك الشاشة بلا تأكيد */
  over: boolean;
  /** فقاعة تشير إلى الدعم */
  supportHint: boolean;
  /** الخروج من الشريط العلوي: نافذة التأكيد في الحصة الجارية */
  requestExit: (opener: HTMLElement) => void;
  /** ترك الشاشة إلى المقرر بعد نهاية الحصة */
  leave: () => void;
  /** أزرار الحصة؛ null قبل أول لقطة */
  controls: ControlsProps | null;
  /** «اضغط على السبورة لتسأل» حين يُفهم النقر ولا شيء آخر يُقال */
  stageHint: boolean;
  /** حالة «اسأل» (`role="status"`) وزرّ «اضغط لتسمع الإجابة»؛ null قبل أن يجهز رابط المدرّس. يُرسم في مكان واحد في كل ترتيب */
  askStatus: ReactNode;
  chat: ChatModel;
  slides: SlidesModel;
  /** null حين لا تنقّل: قبل أول لقطة، وفوق الانقطاع، وبعد نهاية الحصة */
  outline: OutlineModel | null;
  /** السبورة بملء الشاشة بزرّها */
  board: BoardModel;
};

export type ChatModel = {
  shown: boolean;
  /** «باقي لك N إجابات حيّة» في رأس اللوح */
  leftText: string | null;
  close: () => void;
  /** «كمّل» النقاش في أسفل اللوح لا في الشريط */
  continueHere: boolean;
  /** سؤال منطوق جارٍ: «أرسل سؤالك» هو الكهرماني الوحيد */
  recording: boolean;
  onContinue: () => void;
  /** `wide`: السلايدات فوق اللوح وهو مطويّ إلى رأسه */
  collapsed: boolean;
  expand: () => void;
  transcript: (className: string) => ReactNode;
  /** صندوق الكتابة. null بعد نهاية الحصة */
  composer: ReactNode;
};

type SlidesModel = {
  /** معروضة في هذا الترتيب الآن (مفتوحة، ولا سؤال فهم على `compact`، ولا سبورة بملء الشاشة) */
  shown: boolean;
  slide: SlidePage | null;
  url: string | null;
  explain: SlidesExplain | undefined;
  /** صفحات الملف التي يشرحها الموضوع الجاري */
  pages: readonly number[];
  hide: () => void;
  /** `wide`: «كل السلايدات» تعيد اللوح فوق المحادثة */
  showAll: () => void;
  /** `wide`: المحادثة مفتوحة والسلايدات بطاقة صغيرة تحتها */
  card: boolean;
};

export type OutlineModel = {
  open: boolean;
  setOpen: (open: boolean) => void;
  /** يفتحه ويحفظ من فتحه (`opener`): يعود إليه التركيز حين يُغلق */
  openFrom: (opener: HTMLElement) => void;
  /** من فتح الفهرس، إن بقي */
  opener: () => HTMLElement | null;
  source: OutlineSource;
  actions: OutlineActions;
  topics: LessonTopicsState;
  /** الشرح يُسمع الآن */
  live: boolean;
  /** ما يُقال تحت الموضوع الجاري */
  nowLabel: string;
};

export type BoardModel = {
  /** دخلها الطالب بزرّها: «اخرج من ملء الشاشة» يظهر */
  expanded: boolean;
  setExpanded: (expanded: boolean) => void;
};
