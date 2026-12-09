/* أصل الموقع (`https://المضيف`) من الطلب نفسه: لا متغيّر بيئة له، وخريطة الموقع لا يجوز أن تعدّ إلا
   روابط المضيف الذي تُخدَم منه، فاشتقاقه من الطلب صحيحٌ بالبناء. يستعمله `robots.ts` و`sitemap.ts`. */

type HeaderGetter = Pick<Headers, "get">;

/* `مضيف[:منفذ]` عاديّ فقط: حروف وأرقام ونقاط وشرطات. أي قيمة أخرى (مسار · `?` · `<` · فراغ) لا تُكتب
   في المخرَج أبدًا، لأن الترويسة من الزائر. */
const HOST = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*(?::\d{1,5})?$/i;

/* الوسطاء يجمعون القيم بفاصلة؛ والأولى هي ما رآه أول وسيط (أقرب إلى المتصفح). */
function first(value: string | null): string {
  return (value ?? "").split(",")[0].trim();
}

function hostOf(headers: HeaderGetter): string | null {
  for (const name of ["x-forwarded-host", "host"]) {
    const value = first(headers.get(name));
    if (HOST.test(value)) return value.toLowerCase();
  }
  return null;
}

/* `null` حين لا مضيف صالح: يُترك سطر `Sitemap:` وتُترك الخريطة فارغة بدل تخمين. */
export function originOf(headers: HeaderGetter): string | null {
  const host = hostOf(headers);
  if (host === null) return null;
  const hostname = host.replace(/:\d+$/, "");
  const local = hostname === "localhost" || hostname === "127.0.0.1";
  const forwarded = first(headers.get("x-forwarded-proto")).toLowerCase();
  const protocol = forwarded === "http" || forwarded === "https" ? forwarded : local ? "http" : "https";
  return `${protocol}://${host}`;
}
