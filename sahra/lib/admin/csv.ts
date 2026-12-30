/**
 * CSV for the pilot export (pure). RFC 4180 quoting, CRLF line ends and a UTF-8 BOM so
 * Excel opens Arabic correctly. Text cells that start like a formula (= + - @, tab, CR)
 * get a leading apostrophe, so a player's comment can never run as a spreadsheet formula.
 */
export type Cell = string | number | boolean | null | undefined;

const FORMULA = /^[=+\-@\t\r]/;

export function csvCell(v: Cell): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  if (typeof v === "boolean") return v ? "1" : "0";
  const s = FORMULA.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: Cell[][]): string {
  return "\uFEFF" + [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export const PILOT_EXPORTS = ["days", "rooms", "feedback"] as const;
export type PilotExport = (typeof PILOT_EXPORTS)[number];

/** The download's file name: sahra-pilot-<kind>-<from>-to-<to>.csv */
export const exportFileName = (kind: PilotExport, from: string, to: string) => `sahra-pilot-${kind}-${from}-to-${to}.csv`;
