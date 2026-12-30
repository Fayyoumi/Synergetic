import { describe, expect, it } from "vitest";
import { bulkPlan, csvRowToContent, matchesFilter, parseCsv } from "@/lib/admin/content";
import { questionSchema } from "@/lib/content/schemas";
import { wrapText } from "@/lib/share/story";

describe("CSV upload", () => {
  it("parses quotes, escaped quotes, commas and newlines inside quotes", () => {
    const rows = parseCsv('a,b,c\n1,"x, y","he said ""hi"""\n2,"line1\nline2",z\n');
    expect(rows).toEqual([
      { a: "1", b: "x, y", c: 'he said "hi"' },
      { a: "2", b: "line1\nline2", c: "z" },
    ]);
  });

  it("handles CRLF, a BOM and blank lines", () => {
    expect(parseCsv("﻿id,text\r\n\r\nt1,hello\r\n")).toEqual([{ id: "t1", text: "hello" }]);
  });

  it("turns a question row into a valid draft question", () => {
    const [row] = parseCsv(
      "id,lang,category,difficulty,country_tags,question,option_1,option_2,option_3,option_4,answer_index,source_url\n" +
        "geo-0101,ar,geo,easy,JO|PS,ما هي عاصمة فلسطين؟,القدس,غزة,رام الله,نابلس,0,https://example.org\n",
    );
    const q = csvRowToContent("questions", row);
    expect(q).toMatchObject({ country_tags: ["JO", "PS"], options: ["القدس", "غزة", "رام الله", "نابلس"], answer_index: 0, status: "draft" });
    expect(questionSchema.safeParse(q).success).toBe(true);
  });

  it("rejects an approved question without a source", () => {
    const [row] = parseCsv(
      "id,category,difficulty,question,option_1,option_2,option_3,option_4,answer_index,status\ngeo-0102,geo,easy,q,a,b,c,d,1,approved\n",
    );
    expect(questionSchema.safeParse(csvRowToContent("questions", row)).success).toBe(false);
  });
});

describe("story text wrapping", () => {
  const measure = (s: string) => s.length * 10;
  it("wraps by words without breaking them", () => {
    expect(wrapText(measure, "aaa bbb ccc ddd", 75)).toEqual(["aaa bbb", "ccc ddd"]);
  });
  it("keeps an over-long single word on its own line", () => {
    expect(wrapText(measure, "aaaaaaaaaaaa b", 50)).toEqual(["aaaaaaaaaaaa", "b"]);
  });
});

describe("bulk review", () => {
  it("never approves a fact without a source or a banned trait", () => {
    const facts = [{ id: "a", source_url: "https://x.org" }, { id: "b", source_url: null }, { id: "c", source_url: "  " }];
    expect(bulkPlan("bluff", "approve", facts)).toEqual({ apply: ["a"], skipped: { needs_source: 2, banned: 0 } });
    expect(bulkPlan("bluff", "retire", facts).apply).toEqual(["a", "b", "c"]);
    expect(bulkPlan("traits", "approve", [{ id: "t1", banned: true }, { id: "t2", banned: false }])).toEqual({
      apply: ["t2"],
      skipped: { needs_source: 0, banned: 1 },
    });
    expect(bulkPlan("prompts", "approve", [{ id: "p" }]).apply).toEqual(["p"]);
  });

  it("filters by language and searches the text, options and id", () => {
    const row = { id: "knowme-0003-en", lang: "en", text: "Your dream trip?", options: ["Paris", "Petra"] };
    expect(matchesFilter(row, { lang: "all", q: "" })).toBe(true);
    expect(matchesFilter(row, { lang: "ar", q: "" })).toBe(false);
    expect(matchesFilter(row, { lang: "en", q: "petra" })).toBe(true);
    expect(matchesFilter(row, { lang: "en", q: "0003" })).toBe(true);
    expect(matchesFilter(row, { lang: "en", q: "wadi" })).toBe(false);
  });
});
