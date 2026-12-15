/* The actual shell is inside [locale]; this allows a 404 screen before the interface language is set. */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return children;
}
