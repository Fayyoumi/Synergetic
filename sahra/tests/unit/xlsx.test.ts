import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { csvRowToContent } from "@/lib/admin/content";
import { categoryCode, questionsToSheet, sheetToCsvRow, type QuestionRow } from "@/lib/admin/questionSheet";
import { colIndex, readXlsx, sheetRecords, unzip, writeXlsx, zip } from "@/lib/admin/xlsx";
import { questionSchema } from "@/lib/content/schemas";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";

const names = { ar: ar.categories as Record<string, string>, en: en.categories as Record<string, string> };
const q: QuestionRow = {
  id: "geo-0001",
  lang: "ar",
  category: "geo",
  difficulty: "easy",
  question: 'ما هي عاصمة الأردن؟ <"&">',
  options: ["عمّان", "إربد", "العقبة", "الزرقاء"],
  answer_index: 0,
  source_url: "https://en.wikipedia.org/wiki/Amman",
  status: "approved",
  explanation: null,
  country_tags: ["JO"],
};

describe("xlsx", () => {
  it("zips and unzips", () => {
    const files = unzip(zip([{ name: "a.txt", data: Buffer.from("مرحبا") }, { name: "b/c.xml", data: Buffer.from("<x/>") }]));
    expect(files.get("a.txt")?.toString()).toBe("مرحبا");
    expect(files.get("b/c.xml")?.toString()).toBe("<x/>");
  });

  it("column letters", () => {
    expect([colIndex("A1"), colIndex("Z9"), colIndex("AA2"), colIndex("AD10")]).toEqual([0, 25, 26, 29]);
  });

  it("a written question sheet reads back and validates", () => {
    const buf = writeXlsx([{ name: "Trivia questions", rows: questionsToSheet([q], names), rtl: true }]);
    const records = sheetRecords(readXlsx(buf), ["ID", "Question", "Correct (letter)"])!;
    expect(records).toHaveLength(1);
    expect(records[0]["category"]).toBe("جغرافيا / Geography");
    const content = csvRowToContent("questions", sheetToCsvRow(records[0], names));
    const parsed = questionSchema.safeParse(content);
    expect(parsed.success).toBe(true);
    expect(parsed.data).toMatchObject({ id: "geo-0001", category: "geo", answer_index: 0, question: q.question, country_tags: ["JO"], status: "approved" });
  });

  it("reads a workbook made by Excel-style tools (shared strings, formulas, several sheets)", () => {
    const file = path.join(__dirname, "fixtures/questions.xlsx");
    const records = sheetRecords(readXlsx(readFileSync(file)), ["ID", "Question", "Correct (letter)"])!;
    expect(records.length).toBeGreaterThan(0);
    const first = sheetToCsvRow(records[0], names);
    expect(first).toMatchObject({ id: "geo-0001", category: "geo", answer_index: "0" });
    expect(records[0]["correct answer"]).toBe("عمّان"); // a formula's saved value
  });

  it("a wrong letter or category fails validation instead of guessing", () => {
    const row = sheetToCsvRow({ id: "geo-0002", language: "ar", category: "Space", difficulty: "easy", question: "سؤال تجربة طويل؟", "choice a": "1", "choice b": "2", "choice c": "3", "choice d": "4", "correct (letter)": "E", status: "draft" }, names);
    expect(row.answer_index).toBe("");
    expect(questionSchema.safeParse(csvRowToContent("questions", row)).success).toBe(false);
    expect(categoryCode("Geography", names)).toBe("geo");
    expect(categoryCode("جغرافيا", names)).toBe("geo");
    expect(categoryCode("SPORT", names)).toBe("sport");
  });
});
