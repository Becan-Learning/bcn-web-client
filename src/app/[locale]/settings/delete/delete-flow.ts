import type { AuthErrorKey } from "@/lib/auth/errors";

/* `hasPassword`: `null` while the sign-in methods are being read. Only a Google account has no password,
   so it is deleted without a password and the server requires a fresh session. */
export type DeletePlan =
  | { kind: "wait" }
  | { kind: "needPassword" }
  | { kind: "delete"; password: string | null };

export function planDelete(hasPassword: boolean | null, password: string): DeletePlan {
  if (hasPassword === null) return { kind: "wait" };
  if (!hasPassword) return { kind: "delete", password: null };
  return password ? { kind: "delete", password } : { kind: "needPassword" };
}

export type DeleteFailure =
  | { kind: "reauthenticate" }
  | { kind: "error"; field: "password" | "form" };

export function deleteFailure(hasPassword: boolean, key: AuthErrorKey): DeleteFailure {
  if (!hasPassword && key === "sessionNotFresh") return { kind: "reauthenticate" };
  return { kind: "error", field: hasPassword ? "password" : "form" };
}
