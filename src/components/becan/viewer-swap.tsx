"use client";

import type { ReactNode } from "react";
import { useAccount } from "@/lib/auth/client";

/* Swaps part of a static page for the signed-in student's version after mount.

   The static page does not know who is reading it, so the affected part is rendered with the visitor's version
   (the one in the HTML) and the student's version is passed in ready-made from the server. A visitor never
   sees a change, and neither does a student while the session is loading (`isPending`) or if it fails:
   nothing is replaced until an account is confirmed. `SiteAccountLink` uses the same pattern and the same
   session source (Better Auth), so there is no extra request. */
export function ViewerSwap({ guest, student }: { guest: ReactNode; student: ReactNode }) {
  const { account } = useAccount();
  return account ? student : guest;
}
