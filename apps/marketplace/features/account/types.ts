// Plain module (not "use server") so client components can import the types.

export type ActionResult = { ok: true } | { ok: false; error: string };

export type PasskeyRow = {
  id: string;
  name: string | null;
  createdAt: Date | null;
  lastUsedAt: Date | null;
};
