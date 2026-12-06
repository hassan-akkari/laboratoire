import { describe, expect, it } from "vitest";
import { formKey, nextFormState, pickFields } from "./form-state";

const fail = { ok: false, error: "Bad slug.", field: "slug" } as const;

describe("nextFormState", () => {
  it("echoes exactly the whitelisted fields on failure", () => {
    const fd = new FormData();
    fd.set("title", " typed <b>value</b> ");
    fd.set("slug", "");
    fd.set("id", "must-not-echo");
    fd.set("locale", "en");
    const state = nextFormState(fail, fd, ["title", "slug", "missing"]);
    expect(state).toEqual({
      ok: false,
      error: "Bad slug.",
      field: "slug",
      echo: { title: " typed <b>value</b> ", slug: "" },
    });
  });

  it("returns a bare ok state on success and skips non-string values", () => {
    const fd = new FormData();
    fd.set("title", "x");
    expect(nextFormState({ ok: true }, fd, ["title"])).toEqual({ ok: true });
    fd.set("slug", new Blob(["x"]), "f.txt");
    expect(pickFields(fd, ["title", "slug"])).toEqual({ title: "x" });
  });

  it("changes the form key on each failed state", () => {
    const a = nextFormState(fail, new FormData(), ["title"]);
    const fd = new FormData();
    fd.set("title", "changed");
    const b = nextFormState(fail, fd, ["title"]);
    expect(formKey(null)).toBe("initial");
    expect(formKey({ ok: true })).toBe("initial");
    expect(formKey(a)).not.toBe(formKey(b));
  });
});
