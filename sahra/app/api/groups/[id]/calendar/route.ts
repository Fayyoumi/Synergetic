import { NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { gatheringIcs } from "@/lib/groups/ics";
import { serverContext } from "@/lib/server/auth";
import { GroupService } from "@/lib/server/groups";

/**
 * The next gathering as a calendar file, for members only. It links to the group page,
 * never to the invite (calendars get synced and shared).
 */
export async function GET(request: Request, { params }: RouteContext<"/api/groups/[id]/calendar">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  const ctx = await serverContext();
  if (!ctx.ok) return NextResponse.json({ ok: false, error: ctx.error }, { status: ctx.status });
  const group = await new GroupService(ctx.service, ctx.userId).detail(id);
  if (!group) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  if (!group.nextGatheringAt) return NextResponse.json({ ok: false, error: "no_gathering" }, { status: 404 });
  const url = new URL(request.url);
  const locale = url.searchParams.get("locale") === "en" ? "en" : "ar";
  const t = await getTranslations({ locale, namespace: "groups" });
  const page = `${url.origin}${locale === "en" ? "/en" : ""}/groups/${id}`;
  const ics = gatheringIcs({
    groupId: id,
    name: group.name,
    startIso: group.nextGatheringAt,
    summary: t("calendarSummary", { name: group.name }),
    description: t("calendarDescription", { url: page }),
    url: page,
    now: new Date(),
  });
  return new NextResponse(ics, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": 'attachment; filename="sahra-gathering.ics"',
      "cache-control": "no-store",
    },
  });
}
