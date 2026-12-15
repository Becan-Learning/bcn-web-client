import "server-only";

import { headers } from "next/headers";
import { studentHeaders } from "@/lib/auth/forwarded-headers";
import { readBackend } from "@/lib/backend/read-backend";
import { allowanceSchema } from "./schema";

export async function getAllowance() {
  /* Read the request outside the network-error catch so the dynamic-rendering signals stay intact. */
  const forwarded = studentHeaders(await headers());
  return readBackend("/me/allowance", allowanceSchema, { headers: forwarded, cache: "no-store" });
}
