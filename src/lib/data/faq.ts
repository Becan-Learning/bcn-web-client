import type { Localized } from "@/i18n/localized";

/* H1: the student's frequently asked questions.

   **First, by requirement: "وش الفرق بينك وبين ChatGPT؟" (what is the difference between you and ChatGPT?)**: the question that will arrive most,
   and its answer must be somewhere it can be found. That is why it is the first question in the first section, not
   buried in the "About Becan" section.

   The answer compares what the product actually does (the source of the content, the board,
   the question after the explanation), not a claim of general superiority. */

export type Question = {
  q: Localized;
  /** The answer lines: each line is a paragraph */
  a: Localized[];
};

export type FaqGroup = {
  id: string;
  title: Localized;
  questions: Question[];
};

export const FAQ: FaqGroup[] = [
  {
    id: "what",
    title: { ar: "بيكان وش يسوي", en: "What Becan does" },
    questions: [
      {
        q: { ar: "وش الفرق بينك وبين ChatGPT؟", en: "How is Becan different from ChatGPT?" },
        a: [
          { ar: "ChatGPT يجاوب على السؤال اللي تكتبه. بيكان يشرح لك مقررك أنت: يبدأ من الفصل اللي عندك، ويمشي على مواضيعه بالترتيب، ويكتب على سبورة قدامك وهو يتكلّم.", en: "With ChatGPT, you type a question and get an answer. With Becan, you study your course: start from your chapter, follow its topics in order, and see notes written on the board as you listen." },
          { ar: "الفرق العملي في ثلاثة أشياء: المحتوى مبني على مصادر مقررك لا على معرفة عامة، وبيكان يسألك بعد كل موضوع عشان يتأكّد إنك فهمت لا عشان يكمّل الكلام، ويطلع لك في آخر الحصة وين تعثّرت بالضبط ووش الخطأ اللي يفقدك الدرجة فيه.", en: "There are three practical differences: the content uses your course sources; you answer a question after each topic to check your understanding; and you finish with a summary of where you struggled and which mistakes could cost you marks." },
          { ar: "وأنت ما ترفع شيء ولا تكتب برومبت — تختار مقررك وفصلك وبس.", en: "You don’t need to upload anything or write a prompt. Just choose your course and chapter." },
        ],
      },
      {
        q: { ar: "بيكان يغنيني عن المحاضرة؟", en: "Can Becan replace my lectures?" },
        a: [
          { ar: "لا. بيكان مادة مساندة تذاكر بها قبل الاختبار أو بعد محاضرة ما فهمتها. أستاذك يحدّد وش يجي في الاختبار، وإحنا نشرح لك المحتوى ونتأكّد إنك ماسكه.", en: "No. Use Becan to study before an exam or revisit a lecture you didn’t understand. Your lecturer decides what’s on the exam; here, you review the material and check your understanding." },
        ],
      },
      {
        q: { ar: "أقدر أستخدمه على الجوال؟", en: "Can I use it on my phone?" },
        a: [
          { ar: "إي. الحصة تشتغل على الجوال، والأفضل بالوضع الأفقي عشان السبورة تاخذ مساحتها — ونبّهك لها أول ما تبدأ.", en: "Yes. Sessions work on your phone. Landscape gives the board more room — you’ll see a reminder when you start." },
        ],
      },
    ],
  },
  {
    id: "courses",
    title: { ar: "المقررات", en: "Courses" },
    questions: [
      {
        q: { ar: "مقرري مو موجود، وش أسوي؟", en: "My course isn’t listed. What can I do?" },
        a: [
          { ar: "اطلبه من صفحة «اطلب مقررك»: تكتب اسم المقرر أو رمزه وجامعتك، وتوصلك رسالة أول ما يجهز.", en: "Use the “Request your course” page. Enter the course name or code and your university, and you’ll get a message when it’s ready." },
          { ar: "الطلبات المتكرّرة على نفس المقرر ترفعه في الترتيب، فطلبك مو مجرّد تسجيل.", en: "More requests for the same course raise its priority in the queue. Your request helps decide what comes next." },
        ],
      },
      {
        q: { ar: "ليش بعض الفصول مكتوب عليها «قريبًا»؟", en: "Why do some chapters say “Coming soon”?" },
        a: [
          { ar: "لأن محتواها ما جهز بعد. ما نفتح فصلًا قبل ما يكتمل شرحه ويُراجَع — نفضّل نقول لك «مو جاهز» على إن ندخّلك حصة ناقصة.", en: "Their content isn’t ready yet. A chapter opens once its explanation is prepared and reviewed, so you don’t start an unfinished session." },
        ],
      },
    ],
  },
  {
    id: "voice",
    title: { ar: "الصوت والميكروفون", en: "Voice and microphone" },
    questions: [
      {
        q: { ar: "هل تسجّلون صوتي؟", en: "Do you record my voice?" },
        a: [
          { ar: "الميكروفون ما يشتغل إلا لما تضغط زر الكلام — ما فيه استماع مستمر.", en: "Your microphone only turns on when you press the talk button. It doesn’t listen continuously." },
          { ar: "صوتك يتحوّل إلى نصّ عشان يفهم بيكان سؤالك، والتسجيل نفسه يُحذف تلقائيًا خلال 24 ساعة. وما نستعمله في تدريب نماذج.", en: "Your voice is converted to text so Becan can understand your question. The recording is automatically deleted within 24 hours and isn’t used to train models." },
        ],
      },
      {
        q: { ar: "الميكروفون ما يشتغل", en: "My microphone isn’t working" },
        a: [
          { ar: "أول شيء: تأكّد إن المتصفّح أخذ الإذن. إذا رفضته أول مرة، افتح إعدادات الموقع في متصفّحك وفعّل الميكروفون ثم حدّث الصفحة.", en: "First, check your browser’s microphone permission. If you denied it earlier, open the site settings, allow the microphone, then refresh the page." },
          { ar: "على الجوال، أقفل التطبيقات اللي تستعمل الميكروفون — المكالمات وتطبيقات التسجيل تمسكه ولا تشاركه.", en: "On your phone, close other apps using the microphone. Calls and recording apps can prevent your browser from using it." },
          { ar: "وإذا ضل ما يشتغل، تقدر تكمّل الحصة كتابة: تكتب سؤالك بدل ما تنطقه، وبيكان يجاوب بصوته زي ما هو.", en: "If it still doesn’t work, type your questions and continue the session. You’ll still hear the answers by voice." },
        ],
      },
    ],
  },
  {
    id: "money",
    title: { ar: "الباقات والدفع", en: "Plans and payment" },
    questions: [
      {
        q: { ar: "كيف أدفع؟", en: "How do I pay?" },
        a: [
          { ar: "الدفع مرة وحدة في صفحة الدفع، بمدى أو فيزا أو ماستركارد. تختار باقتك من صفحة الباقات، وتدفع، وتنفتح باقتك والمحتوى فورًا بدون ما تنتظر أحد.", en: "You pay once, on the payment page, by mada, Visa or Mastercard. Choose your plan on the Plans page and pay; your plan and its content open right away, with no waiting for anyone." },
          { ar: "بيانات بطاقتك يعالجها مزوّد الدفع، وما نحفظها عندنا.", en: "The payment provider handles your card details. Becan never stores them." },
        ],
      },
      {
        q: { ar: "عندي كود خصم، وين أحطه؟", en: "I have a discount code. Where do I enter it?" },
        a: [
          { ar: "تكتبه في صفحة الدفع قبل ما تدفع، وتشوف السعر بعد الخصم قبل ما تأكّد. كل حساب يستخدم الكود مرة وحدة، وبعض الأكواد تكون لباقات معيّنة أو لمدة محدودة.", en: "Enter it on the payment page before you pay, and you’ll see the price after the discount before you confirm. Each account can use a code once, and some codes apply only to certain plans or for a limited time." },
        ],
      },
      {
        q: { ar: "إلى متى تصلح باقتي؟", en: "How long does my plan last?" },
        a: [
          { ar: "الباقة المدفوعة تصلح حتى نهاية الفاينل. ما نخصم منك شيء بعدها، وترجع لك الباقة المجانية.", en: "A paid plan lasts until the end of finals. Nothing is charged after that, and you go back to the free plan." },
        ],
      },
      {
        q: { ar: "وش الفرق بين الباقات؟", en: "What is the difference between the plans?" },
        a: [
          { ar: "بيكان نفسه في كل الباقات. الفرق فيما تفتحه لك: المجانية تفتح الفصل الأول من كل مقرر، و«مادة واحدة» تفتح مقررًا كاملًا تختاره، و«كل المواد» تفتح كل المقررات، حتى اللي نضيفها لاحقًا.", en: "Becan is the same on every plan. The difference is what it opens: Free opens the first chapter of every course, Single course opens one whole course that you choose, and All courses opens every course, including the ones we add later." },
        ],
      },
      {
        q: { ar: "وش يصير لو خلصت أسئلتي؟", en: "What happens if I run out of live answers?" },
        a: [
          { ar: "الشرح الأساسي يبقى متاح لك كامل، واللي يوقف هو أسئلتك للمعلّم.", en: "The base explanation stays fully available. Only the live answers to your questions stop." },
          { ar: "في الباقة المجانية ترجع لك أسئلتك مع بداية الاستخدام الشهري الجديد، بعد 30 يومًا من بداية الأول.", en: "On the free plan your live answers come back 30 days after your period starts." },
        ],
      },
      {
        q: { ar: "الأسعار شاملة الضريبة؟", en: "Do prices include VAT?" },
        a: [
          { ar: "إي، السعر اللي تشوفه هو اللي تدفعه، وما فيه رسوم تنضاف. والسعر المشطوب جنبه هو السعر قبل عرض الفاينل.", en: "Yes. You pay the price shown, with no added charges. The struck-through price beside it is the price before the finals offer." },
        ],
      },
    ],
  },
];
