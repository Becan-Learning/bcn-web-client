/* «رأى الجولة» لكل حساب على هذا الجهاز: لا حقل في الخادم لهذا، فيُحفظ في `localStorage` بمفتاح فيه معرّف الحساب
   (طالبان على متصفح واحد لا يرثان ما رآه الآخر). التخزين قد يرمي (وضع خاص، بيانات موقع محجوبة): القراءة تعدّ
   «لم يرَ» والكتابة تُهمَل، ويبقى «مرة واحدة» داخل الصفحة الجارية بحالة المكوّن. */

export const tourKey = (accountId: string) => `becan:session-tour:${accountId}`;

export function hasSeenTour(accountId: string): boolean {
  try {
    return localStorage.getItem(tourKey(accountId)) === "1";
  } catch {
    return false;
  }
}

export function markTourSeen(accountId: string): void {
  try {
    localStorage.setItem(tourKey(accountId), "1");
  } catch {
    /* التخزين محجوب — تُعرض الجولة مرة واحدة في هذه الصفحة وحسب. */
  }
}
