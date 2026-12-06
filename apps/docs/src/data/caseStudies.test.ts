import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BOOKABLE_LIVE_URL,
  BOOKABLE_REPO_URL,
  caseStudiesContent,
} from "./caseStudies";
import { LOCALES } from "../i18n/locale";
import en from "../content/data/portfolio-content.en.json";
import it_ from "../content/data/portfolio-content.it.json";
import fr from "../content/data/portfolio-content.fr.json";
import de from "../content/data/portfolio-content.de.json";

const cvContent = { en, it: it_, fr, de } as const;

describe("Bookable as the flagship project", () => {
  it.each(LOCALES)("is the first case study in %s with demo, code and limits", (locale) => {
    const studies = caseStudiesContent[locale].caseStudies;
    const first = studies[0];

    expect(first.id).toBe("booking-checkout");
    expect(first.liveUrl).toBe(BOOKABLE_LIVE_URL);
    expect(first.repoUrl).toBe(BOOKABLE_REPO_URL);
    expect(first.limits?.length).toBeGreaterThanOrEqual(3);
    expect(first.variants?.map((v) => v.label)).toEqual(["Editorial", "Warm", "Bold"]);
  });

  it.each(LOCALES)("keeps the same case studies, in order, in %s", (locale) => {
    const ids = caseStudiesContent[locale].caseStudies.map((s) => s.id);
    expect(ids).toEqual(["booking-checkout", "outlier-lab", "hospitality-ecommerce", "bootstrap-tailwind"]);
  });

  it.each(LOCALES)("marks Bookable and Outlier Lab as personal and the rest as professional in %s", (locale) => {
    const kinds = caseStudiesContent[locale].caseStudies.map((s) => [s.id, s.kind]);
    expect(kinds).toEqual([
      ["booking-checkout", "personal"],
      ["outlier-lab", "personal"],
      ["hospitality-ecommerce", "professional"],
      ["bootstrap-tailwind", "professional"],
    ]);
  });

  it("points the code link at the booking-service folder of the public repo", () => {
    expect(BOOKABLE_REPO_URL).toMatch(
      /^https:\/\/github\.com\/hassan-akkari\/laboratoire\/tree\/main\/apps\/booking-service$/,
    );
  });

  it.each(LOCALES)("CV projects in %s link Bookable to demo + source and the monorepo to its repo", (locale) => {
    const projects = cvContent[locale].cvProjects;
    expect(projects[0].name).toMatch(/^Bookable/);
    expect(projects[0].liveUrl).toBe(BOOKABLE_LIVE_URL);
    expect(projects[0].repoUrl).toBe(BOOKABLE_REPO_URL);
    expect(projects[1].repoUrl).toBe("https://github.com/hassan-akkari/laboratoire");
  });
});

describe("Outlier Lab as the second personal project", () => {
  it.each(LOCALES)("is local-only in %s: screens showcase, honest limits, no live or code link", (locale) => {
    const study = caseStudiesContent[locale].caseStudies.find((s) => s.id === "outlier-lab");
    expect(study).toBeDefined();
    expect(study!.liveUrl).toBeUndefined();
    expect(study!.repoUrl).toBeUndefined();
    expect(study!.limits?.length).toBeGreaterThanOrEqual(3);
    expect(study!.variants).toHaveLength(4);
    expect(study!.showcase?.hint).toBeTruthy();
    expect(study!.showcase?.frameNoun).toBeTruthy();
    // No public demo, so its limits are not called "demo limits".
    expect(study!.limitsLabel).toBeTruthy();
  });

  it("uses the same four screens in every locale, and they exist in public/", () => {
    const images = LOCALES.map((locale) =>
      caseStudiesContent[locale].caseStudies.find((s) => s.id === "outlier-lab")!.variants!.map((v) => v.image),
    );
    for (const list of images) expect(list).toEqual(images[0]);
    for (const image of images[0]) {
      expect(existsSync(join(__dirname, "../../public", image)), image).toBe(true);
    }
  });
});
