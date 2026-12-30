import { describe, expect, it } from "vitest";
import { csvCell, exportFileName, toCsv } from "@/lib/admin/csv";

describe("pilot CSV", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell("حلوة")).toBe("حلوة");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('قال "يلا"')).toBe('"قال ""يلا"""');
    expect(csvCell("one\ntwo")).toBe('"one\ntwo"');
    expect(csvCell(" padded")).toBe('" padded"');
  });

  it("writes numbers, booleans and blanks plainly", () => {
    expect(csvCell(4.5)).toBe("4.5");
    expect(csvCell(-3)).toBe("-3");
    expect(csvCell(Number.NaN)).toBe("");
    expect(csvCell(true)).toBe("1");
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });

  it("never lets a comment run as a spreadsheet formula", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("-1")).toBe("'-1");
    expect(csvCell("@me")).toBe("'@me");
  });

  it("starts with a BOM and ends every line with CRLF", () => {
    const s = toCsv(["day", "rooms"], [["2026-12-01", 3], ["2026-12-02", 0]]);
    expect(s).toBe("\uFEFFday,rooms\r\n2026-12-01,3\r\n2026-12-02,0\r\n");
    expect(exportFileName("rooms", "2026-12-01", "2026-12-30")).toBe("sahra-pilot-rooms-2026-12-01-to-2026-12-30.csv");
  });
});
