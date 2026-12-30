import { NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";
import { exportFileName, PILOT_EXPORTS, toCsv, type Cell, type PilotExport } from "@/lib/admin/csv";
import { adminContext } from "@/lib/server/admin";
import { pilotFeedback, pilotMetrics, pilotRange } from "@/lib/server/pilot";

type Day = { day: string; rooms_created: number; avg_players: number | null; avg_night_minutes: number | null; replay_rate: number | null; share_rate: number | null };
type RoomRow = { code: string; day: string; players: number; games: number; minutes: number | null; shares: number; replayed: boolean };

const ammanDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Amman" }).format(new Date(iso));

/**
 * The pilot dashboard as CSV (admins only): per day, per room, or the night ratings.
 * Column names follow ?locale=ar|en; numbers stay in Western digits so spreadsheets can sum them.
 * No names or ids of people, and flagged comments are left blank.
 */
export async function GET(request: Request) {
  const ctx = await adminContext();
  if (!ctx.ok) return ctx.response;
  const url = new URL(request.url);
  const kind = url.searchParams.get("kind") as PilotExport | null;
  const range = pilotRange(url);
  if (!range || !kind || !PILOT_EXPORTS.includes(kind)) return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  const locale = url.searchParams.get("locale") === "en" ? "en" : "ar";
  const t = await getTranslations({ locale, namespace: "admin" });

  let header: string[];
  let rows: Cell[][];
  if (kind === "feedback") {
    const list = await pilotFeedback(ctx.db, range.from, range.to, 10_000);
    const label = { great: t("feedbackGreat"), ok: t("feedbackOk"), meh: t("feedbackMeh") };
    header = [t("day"), t("code"), t("exportRating"), t("exportComment")];
    rows = list.map((r) => [ammanDay(r.created_at), r.rooms?.code ?? "", label[r.rating], r.flagged ? "" : r.comment]);
  } else {
    let metrics: { days: Day[]; rooms: RoomRow[] };
    try {
      metrics = await pilotMetrics(ctx.db, range.from, range.to);
    } catch {
      return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
    }
    if (kind === "days") {
      header = [t("day"), t("rooms"), t("avgPlayers"), t("avgNight"), t("replayRate"), t("shareRate")];
      rows = metrics.days.map((d) => [d.day, d.rooms_created, d.avg_players, d.avg_night_minutes, d.replay_rate, d.share_rate]);
    } else {
      header = [t("code"), t("day"), t("players"), t("games"), t("minutes"), t("shares"), t("replayed")];
      rows = metrics.rooms.map((r) => [r.code, r.day, r.players, r.games, r.minutes, r.shares, r.replayed ? t("yes") : t("no")]);
    }
  }
  return new NextResponse(toCsv(header, rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${exportFileName(kind, range.from, range.to)}"`,
      "cache-control": "no-store",
    },
  });
}
