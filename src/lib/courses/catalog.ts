import "server-only";

import { z } from "zod";
import type { Localized } from "@/i18n/localized";
import { readBackend } from "@/lib/backend/read-backend";

export type Institution = {
  id: string;
  name: Localized;
  majors: { id: string; name: Localized }[];
};

const localizedSchema = z.object({ ar: z.string(), en: z.string() });
const institutionsSchema = z.array(z.object({
  id: z.string(),
  name: localizedSchema,
  majors: z.array(z.object({ id: z.string(), name: localizedSchema })),
}));

export async function getInstitutions(): Promise<Institution[]> {
  const result = await readBackend("/institutions", institutionsSchema, { next: { revalidate: 300 } });
  return result.ok ? result.data : [];
}
