import { describe, expect, it } from "vitest";
import {
  LISTING_FIELDS,
  MEDIA_FIELDS,
  MEDIA_ROWS,
  formKey,
  nextFormState,
  pickFields,
} from "./formState";

const fail = { ok: false, error: "Bad slug.", field: "slug" } as const;

describe("nextFormState", () => {
  it("echoes every submitted listing field unchanged on failure", () => {
    const fd = new FormData();
    const sent: Record<string, string> = {};
    LISTING_FIELDS.forEach((k, i) => {
      sent[k] = i % 2 ? `  value ${i} with <b>markup</b> ` : "";
      fd.set(k, sent[k]);
    });
    fd.set("listingId", "must-not-echo");
    fd.set("locale", "en");
    const state = nextFormState(fail, fd, LISTING_FIELDS);
    expect(state).toEqual({ ok: false, error: "Bad slug.", field: "slug", echo: sent });
    expect(state?.echo).not.toHaveProperty("listingId");
    expect(state?.echo).not.toHaveProperty("locale");
  });

  it("echoes all media rows and the chosen cover", () => {
    const fd = new FormData();
    for (let i = 0; i < MEDIA_ROWS; i++) {
      fd.set(`mediaUrl_${i}`, i === 4 ? "javascript:x" : `https://cdn.example.com/${i}.jpg`);
      fd.set(`mediaAlt_${i}`, `alt ${i}`);
    }
    fd.set("cover", "7");
    const echo = nextFormState(fail, fd, MEDIA_FIELDS)?.echo ?? {};
    expect(Object.keys(echo)).toHaveLength(MEDIA_ROWS * 2 + 1);
    expect(echo.cover).toBe("7");
    expect(echo.mediaUrl_4).toBe("javascript:x");
    expect(echo.mediaAlt_11).toBe("alt 11");
  });

  it("returns a bare ok state on success and skips non-string values", () => {
    const fd = new FormData();
    fd.set("title", "x");
    expect(nextFormState({ ok: true, data: undefined }, fd, LISTING_FIELDS)).toEqual({ ok: true });
    fd.set("slug", new Blob(["x"]), "f.txt");
    expect(pickFields(fd, ["title", "slug"])).toEqual({ title: "x" });
  });

  it("changes the form key on each failed state", () => {
    const a = nextFormState(fail, new FormData(), LISTING_FIELDS);
    const fd = new FormData();
    fd.set("title", "changed");
    const b = nextFormState(fail, fd, LISTING_FIELDS);
    expect(formKey(null)).toBe("initial");
    expect(formKey(a)).not.toBe(formKey(b));
  });
});
