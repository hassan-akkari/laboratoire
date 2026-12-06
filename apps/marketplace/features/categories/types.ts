// Plain module (not "use server") so client components can import the types.

export type { FormState } from "@/lib/form-state";

export type CategoryNode = {
  id: string;
  slug: string;
  name: string;
  icon: string | null;
  active: boolean;
  children: CategoryNode[];
};
