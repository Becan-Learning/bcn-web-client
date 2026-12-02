/* خطوط المسرح: يخدمها التطبيق من `public/stage-fonts/` (يحدّثها `scripts/update-stage.sh`).

   `loadStageFonts` في bcn-stage يحفظ وعده الأول للأبد، فإن فشل (شبكة انقطعت لحظة الفتح) أعاد الرفضَ نفسه
   في كل محاولة ولم تنجح «جرّب مرة ثانية» بلا إعادة تحميل الصفحة. لذلك تسجّل المحاولة التالية بعد الفشل الوجوهَ
   بنفسها من ثوابت الحزمة المصدَّرة، وتحذف الوجوه الفاشلة قبلها، ولا نحفظ فشلًا. */

type StageModule = typeof import("@becan/stage");

export const STAGE_FONTS_URL = "/stage-fonts/";

let state: "fresh" | "failed" | "loaded" = "fresh";

export async function ensureStageFonts(stage: StageModule): Promise<void> {
  if (state === "loaded") return;
  if (state === "fresh") {
    try {
      await stage.loadStageFonts(STAGE_FONTS_URL);
      state = "loaded";
      return;
    } catch (error) {
      state = "failed";
      throw error;
    }
  }
  for (const face of [...document.fonts]) {
    if (face.family.replace(/["']/g, "") === stage.STAGE_FONT && face.status === "error") document.fonts.delete(face);
  }
  const root = new URL(STAGE_FONTS_URL, document.baseURI);
  const faces: FontFace[] = [];
  for (const [subset, range] of Object.entries(stage.FONT_SUBSETS)) {
    for (const weight of stage.FONT_WEIGHTS) {
      const url = new URL(stage.fontFile(subset, weight), root).href;
      const face = new FontFace(stage.STAGE_FONT, `url(${url}) format("woff2")`, { weight: String(weight), unicodeRange: range, display: "block" });
      document.fonts.add(face);
      faces.push(face);
    }
  }
  await Promise.all(faces.map((face) => face.load()));
  state = "loaded";
}

/** للاختبار وحده. */
export function resetStageFontsForTests() {
  state = "fresh";
}
