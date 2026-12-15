import { El_Messiri, IBM_Plex_Sans_Arabic } from "next/font/google";

/* The font is not variable; the weights are explicit, and the token --bcn-font-sans reads its variable. */
export const ibmPlexSansArabic = IBM_Plex_Sans_Arabic({
  variable: "--font-ibm-plex-arabic",
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

/* The display font — El Messiri, the logo font, for headings only. */
export const elMessiri = El_Messiri({
  variable: "--font-el-messiri",
  subsets: ["arabic", "latin"],
  display: "swap",
});
