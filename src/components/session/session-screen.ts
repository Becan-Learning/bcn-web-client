import type { ReactNode, RefObject } from "react";
import { titleIn, type ChapterLesson, type Lang, type LessonTopic, type SessionSnapshot } from "@becan/player";
import { offersContinue, type Phase, type ProgressFeed } from "@/lib/session/screen-snapshot";
import type { SlidePage } from "@/lib/session/slides";
import type { ControlsProps } from "./session-controls";
import type { OutlineActions } from "./session-outline";
import type { SlidesExplain } from "./slides-pane";
import type { StageHandle } from "./stage-frame";
import type { LessonTopicsState, OutlineSource } from "./use-lesson-topics";
import type { Arrangement } from "./use-session-layout";

/* ما تعرضه شاشة الحصة الجارية، مشتقًّا مرة واحدة (`useSessionScreen` في `use-session-screen.ts`): الحالة والأفعال كلها هنا،
   و`SessionLayout` يرتّبها ولا يقرّر شيئًا من منطق الحصة. المراجع إلى عناصر الصفحة خارج النموذج (`LayoutProps`): النموذج يُقرأ
   أثناء الرسم والمراجع لا تُقرأ فيه. وما يُشتقّ بلا React (موضع الطالب، ومكان «كمّل» والمحادثة، وتلميح السبورة) دوالّ نقيّة هنا. */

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

/* ————— ما يُشتقّ بلا React ————— */

/** موضع الطالب في الفصل من اللقطة: رقم الدرس (null قبل أن يُعرف)، ورقم الموضوع بين مواضيع الدرس، وعنوانه (محتوى بلغة الشرح؛
    عنوان الدرس بلا موضوع، وnull قبل أن يُعرف الدرس)، والموضوع نفسه (سلايداته لشريط المصغّرات). */
export type ScreenPlace = {
  lesson: number | null;
  topic: { number: number; total: number } | null;
  title: string | null;
  topicEntry: LessonTopic | null;
};

export function screenPlace(snapshot: SessionSnapshot | null, lessons: readonly ChapterLesson[], lang: Lang): ScreenPlace {
  const topics = snapshot?.manifest?.topics ?? [];
  const topicIndex = snapshot?.topic ? topics.findIndex((x) => x.slug === snapshot.topic) : -1;
  const topicEntry = topicIndex >= 0 ? topics[topicIndex] : null;
  const lessonIndex = snapshot ? lessons.findIndex((x) => x.slug === snapshot.lesson) : -1;
  return {
    lesson: lessonIndex < 0 ? null : lessonIndex + 1,
    topic: topicEntry ? { number: topicIndex + 1, total: topics.length } : null,
    title: topicEntry ? titleIn(topicEntry.title, lang, topicEntry.slug) : snapshot?.manifest ? titleIn(snapshot.manifest.title, lang, snapshot.manifest.lesson) : null,
    topicEntry,
  };
}

/** صفحات الملف المعروض التي يشرحها الموضوع الجاري، لشريط المصغّرات */
export function topicPagesIn(topic: LessonTopic | null, file: string | null): number[] {
  if (!topic || file === null) return [];
  return (topic.slides ?? []).filter((range) => range.file === file).flatMap((range) => range.pages);
}

/** أين المحادثة و«كمّل»: على `wide` تُطوى المحادثة إلى رأسها حين يطلب الطالب السلايدات فوقها؛ و«كمّل» النقاش في اللوح المفتوح (لا
    يتكرّر الكهرماني في الشريط)، إلا مطويًّا فيبقى في الشريط. */
export function chatPlacement({
  arrangement,
  chatShown,
  slidesShown,
  slidesFirst,
  snapshot,
}: {
  arrangement: Arrangement;
  chatShown: boolean;
  slidesShown: boolean;
  slidesFirst: boolean;
  snapshot: SessionSnapshot | null;
}): { collapsed: boolean; continueHere: boolean } {
  const collapsed = arrangement === "wide" && chatShown && slidesShown && slidesFirst;
  return { collapsed, continueHere: !collapsed && chatShown && snapshot !== null && offersContinue(snapshot) && !snapshot.ended };
}

/** «اضغط على السبورة لتسأل» حين يُفهم النقر ولا شيء آخر يُقال: «اسأل» جاهز وغير مقفل، واللوح مغلق، والشرح في موضوع أو مقدّمة */
export function offersStageHint({ askReady, askBlocked, chatShown, snapshot }: {
  askReady: boolean;
  askBlocked: boolean;
  chatShown: boolean;
  snapshot: SessionSnapshot | null;
}): boolean {
  return askReady && !askBlocked && !chatShown && snapshot !== null && (snapshot.phase === "topic" || snapshot.phase === "intro");
}
