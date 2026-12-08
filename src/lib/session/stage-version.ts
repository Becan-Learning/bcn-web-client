/* إصدار bcn-stage المضمَّن: مصدره الوحيد مواصفة التبعية في `package.json` (`file:vendor/becan-stage-<n>.tgz`) التي يكتبها `scripts/update-stage.sh`.
   منه يُسمّى مجلد الخطوط `public/stage-fonts/<n>/` (خطّ المحرّك الجديد لا يُقرأ من نسخة قديمة في ذاكرة المتصفح)، ومنه يُبنى `STAGE_FONTS_URL`.
   بلا ملفات من المشروع هنا كي يستورده `next.config.ts` و`vitest.config.ts` بمسار نسبي. */

export function stageVersionFrom(spec: string): string {
  const match = /becan-stage-(\d+\.\d+\.\d+)\.tgz$/.exec(spec);
  if (!match) throw new Error(`Cannot read the bcn-stage version from the dependency "${spec}" (expected file:vendor/becan-stage-<n>.tgz)`);
  return match[1];
}
