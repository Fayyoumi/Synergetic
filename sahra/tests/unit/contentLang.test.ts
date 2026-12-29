import { describe, expect, it } from "vitest";
import { langsFor, preferLang } from "@/lib/content/lang";
import { normalizeAnswer } from "@/lib/game/normalize";
import bluff from "@/content/bluff.json";
import charades from "@/content/charades.json";
import knowme from "@/content/knowme.json";
import lists from "@/content/lists.json";
import prompts from "@/content/prompts.json";
import traits from "@/content/traits.json";

const rows = [
  { id: "a1", lang: "ar" },
  { id: "a2", lang: "ar" },
  { id: "e1", lang: "en" },
];

describe("content language", () => {
  it("Arabic never gets English; English falls back to Arabic when there's too little", () => {
    expect(langsFor("ar")).toEqual(["ar"]);
    expect(langsFor("en")).toEqual(["en", "ar"]);
    expect(preferLang(rows, "ar").map((r) => r.id)).toEqual(["a1", "a2"]);
    expect(preferLang(rows, "en").map((r) => r.id)).toEqual(["e1"]);
    expect(preferLang(rows, "en", 2).map((r) => r.id)).toEqual(["a1", "a2"]);
    expect(preferLang(rows, undefined).map((r) => r.id)).toEqual(["a1", "a2"]);
  });

  it("loose matching ignores case and a leading English 'the'", () => {
    expect(normalizeAnswer("The Dead Sea")).toBe(normalizeAnswer("dead sea"));
    expect(normalizeAnswer("the")).toBe("the");
  });

  it("every English item is a draft translation of an Arabic one", () => {
    for (const set of [prompts, knowme, bluff, lists, traits.traits]) {
      const ar = new Set(set.filter((x) => x.lang === "ar").map((x) => x.id));
      const en = set.filter((x) => x.lang === "en");
      expect(en.length).toBe(ar.size);
      for (const x of en) {
        expect(x.id.endsWith("-en")).toBe(true);
        expect(ar.has(x.id.slice(0, -3))).toBe(true);
        expect(x.status).toBe("draft");
        expect(/[\u0600-\u06FF]/.test(JSON.stringify(x))).toBe(false);
      }
    }
    const enWords = charades.filter((x) => x.lang === "en");
    expect(enWords.length).toBe(charades.filter((x) => x.lang === "ar").length);
    expect(enWords.every((x) => x.status === "draft")).toBe(true);
    // Facts and lists stay unsourced drafts until an admin adds a source.
    for (const x of [...bluff, ...lists].filter((x) => x.lang === "en")) expect(x.source_url).toBeNull();
  });
});
