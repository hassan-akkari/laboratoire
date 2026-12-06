import { z } from "zod";
import { isValidSlug } from "@/lib/slug";

export { fromZod } from "@/features/vendors/schemas";

// Optional text fields arrive as "" from an untouched form input.
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

export const categorySchema = z.object({
  slug: z
    .string()
    .trim()
    .refine(isValidSlug, "Use 3-60 lowercase letters, digits and single hyphens (not a reserved word)."),
  name: z.string().trim().min(2, "Use at least 2 characters.").max(80),
  description: optionalText(500),
  icon: optionalText(40),
  parentId: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => v === undefined || z.uuid().safeParse(v).success, "Choose a valid parent."),
});

export const idSchema = z.uuid();
export const idListSchema = z.array(z.uuid()).min(1);

export type CategoryInput = z.input<typeof categorySchema>;
