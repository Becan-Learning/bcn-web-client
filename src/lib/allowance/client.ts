import { browserBackend } from "@/lib/backend/browser";
import { allowanceSchema, type Allowance } from "./schema";

export async function readSessionAllowance(signal: AbortSignal): Promise<Allowance | null> {
  const result = await browserBackend().request("/api/v1/me/allowance", allowanceSchema, { cache: "no-store", signal });
  return result.ok ? result.data : null;
}
