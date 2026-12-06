// Plain module (not "use server") so client components can import the types.

export type FormState = {
  ok: boolean;
  error?: string;
  field?: string;
} | null;
