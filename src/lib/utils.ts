import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/* For the new Radix wrappers only. The ported kit components build their classes
   conditionally and do not stack them (pitfall 8 in docs/STATE.md). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
