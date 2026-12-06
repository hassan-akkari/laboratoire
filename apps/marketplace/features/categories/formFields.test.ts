import { describe, expect, it } from "vitest";
import { nextFormState } from "@/lib/form-state";
import { CATEGORY_FIELDS } from "./formFields";

const fail = { ok: false, error: "That slug is taken.", field: "slug" } as const;

describe("category form whitelist", () => {
  it("covers every input of the create and edit dialog", () => {
    expect([...CATEGORY_FIELDS].sort()).toEqual(
      ["name", "slug", "description", "icon", "parentId"].sort(),
    );
  });

  it("echoes every submitted field unchanged and never the id or locale", () => {
    const fd = new FormData();
    const sent: Record<string, string> = {};
    CATEGORY_FIELDS.forEach((k, i) => {
      sent[k] = i % 2 ? ` typed ${k} <b>${i}</b> ` : "";
      fd.set(k, sent[k]);
    });
    fd.set("id", "3f6c1a52-2c1e-4f39-9d55-0d9c5d0f0b11");
    fd.set("locale", "en");
    const state = nextFormState(fail, fd, CATEGORY_FIELDS);
    expect(state).toEqual({ ...fail, echo: sent });
    expect(state?.echo).not.toHaveProperty("id");
    expect(state?.echo).not.toHaveProperty("locale");
  });
});
