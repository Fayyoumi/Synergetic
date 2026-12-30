import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { csvRowToContent, UPLOAD_KINDS } from "@/lib/admin/content";
import { SHEETS } from "@/lib/admin/contentSheets";
import { readXlsx, sheetByName, writeXlsx } from "@/lib/admin/xlsx";
import { bluffSchema, charadesWordSchema, knowMeSchema, nameAllListSchema, promptSchema, questionSchema, traitSchema } from "@/lib/content/schemas";
import bluff from "@/content/bluff.json";
import charades from "@/content/charades.json";
import knowme from "@/content/knowme.json";
import lists from "@/content/lists.json";
import prompts from "@/content/prompts.json";
import questions from "@/content/questions.json";
import traits from "@/content/traits.json";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";

const names = { ar: ar.categories as Record<string, string>, en: en.categories as Record<string, string> };
const SCHEMAS = { questions: questionSchema, charades: charadesWordSchema, traits: traitSchema, prompts: promptSchema, knowme: knowMeSchema, bluff: bluffSchema, lists: nameAllListSchema } as const;
const SEEDS: Record<string, Record<string, unknown>[]> = {
  questions,
  charades,
  traits: (traits.traits as Record<string, unknown>[]).filter((t) => !t.banned),
  prompts,
  knowme,
  bluff,
  lists,
};
// The fields a sheet carries, per type (what the round trip must keep).
const FIELDS: Record<string, string[]> = {
  questions: ["id", "lang", "category", "difficulty", "question", "options", "answer_index", "source_url", "status"],
  charades: ["lang", "word", "category", "difficulty", "status"],
  traits: ["id", "lang", "text", "mood_min", "status"],
  prompts: ["id", "lang", "text", "mood_min", "status"],
  knowme: ["id", "lang", "text", "options", "mood_min", "status"],
  bluff: ["id", "lang", "text", "answer", "decoys", "mood_min", "source_url", "status"],
  lists: ["id", "lang", "title", "seconds", "items", "source_url", "status"],
};
const pick = (r: Record<string, unknown>, keys: string[]) => Object.fromEntries(keys.map((k) => [k, r[k] ?? null]));

describe("the content workbook", () => {
  it("has one sheet per uploadable type", () => {
    expect(SHEETS.map((s) => s.kind).sort()).toEqual([...UPLOAD_KINDS].sort());
    expect(new Set(SHEETS.map((s) => s.sheet)).size).toBe(SHEETS.length);
  });

  it("every seed file goes out to Excel and comes back the same, and still validates", () => {
    const buf = writeXlsx(SHEETS.map((s) => ({ name: s.sheet, rows: [[...s.headers], ...s.toRows(SEEDS[s.kind], names)] })));
    const sheets = readXlsx(buf);
    for (const spec of SHEETS) {
      const records = sheetByName(sheets, spec.sheet, spec.required);
      expect(records, spec.sheet).not.toBeNull();
      const back = spec.fromRecords(records!, names).map((r) => SCHEMAS[spec.kind].parse(csvRowToContent(spec.kind, r)) as Record<string, unknown>);
      expect(back.map((r) => pick(r, FIELDS[spec.kind])), spec.sheet).toEqual(SEEDS[spec.kind].map((r) => pick(r, FIELDS[spec.kind])));
    }
  });

  it("reads the workbook the owner was sent (several sheets, formulas, shared strings)", () => {
    // tests/unit/fixtures/questions.xlsx has the trivia, True or made up and Name them all sheets.
    const sheets = readXlsx(readFileSync(path.join(__dirname, "fixtures/questions.xlsx")));
    for (const kind of ["questions", "bluff", "lists"] as const) {
      const spec = SHEETS.find((s) => s.kind === kind)!;
      const back = spec.fromRecords(sheetByName(sheets, spec.sheet, spec.required)!, names).map((r) => SCHEMAS[kind].safeParse(csvRowToContent(kind, r)));
      expect(back.length, kind).toBe(SEEDS[kind].length);
      expect(back.every((r) => r.success), kind).toBe(true);
    }
  });

  it("a list with an empty item row or stray separators still reads cleanly", () => {
    const spec = SHEETS.find((s) => s.kind === "lists")!;
    const rows = spec.fromRecords(
      [
        { "list id": "list-0099", language: "ar", "list title": "تجربة", seconds: "60", "correct item": "أ", "also accepted (aliases)": "ا | آ", status: "draft" },
        { "list id": "list-0099", "correct item": "" },
        { "list id": "list-0099", "correct item": "ب;ج", "also accepted (aliases)": "" },
        { "list id": "list-0099", "correct item": "د" },
      ],
      names,
    );
    const parsed = nameAllListSchema.parse(csvRowToContent("lists", rows[0]));
    expect(parsed.items).toEqual([
      { name: "أ", aliases: ["ا", "آ"] },
      { name: "ب ج", aliases: [] },
      { name: "د", aliases: [] },
    ]);
  });
});
