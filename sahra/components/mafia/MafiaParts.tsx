"use client";

import { useLocale, useTranslations } from "next-intl";
import { ROLES, type MafiaPhase, type MafiaRole, type PointEntry } from "@/lib/game/mafia";
import { formatNumber, formatPoints } from "@/lib/i18n/digits";
import type { MafiaPublicView } from "@/lib/rooms/game";

/** "الليلة ٢" / "النهار ٢" / "النتيجة" in a tomato chip (as in the design). */
export function PhaseChip({ phase, round, large }: { phase: MafiaPhase; round: number; large?: boolean }) {
  const t = useTranslations("mafia.phase");
  const locale = useLocale();
  if (phase === "lobby") return null;
  return (
    <span className={`rounded-full bg-tomato font-bold text-cream ${large ? "px-5 py-2 text-2xl" : "px-3 py-1 text-sm"}`} data-testid="mafia-phase">
      {t(phase, { n: formatNumber(round, locale) })}
    </span>
  );
}

/** The roles in this game, e.g. "المافيا ×١ · المختار ×١ …" (public, as at a real table). */
export function RolesInGame({ counts, large }: { counts: Partial<Record<MafiaRole, number>>; large?: boolean }) {
  const t = useTranslations("mafia");
  const locale = useLocale();
  const list = ROLES.filter((r) => counts[r]).map((r) => t("roleCount", { role: t(`roles.${r}.name`), n: formatNumber(counts[r]!, locale) }));
  return <p className={large ? "text-2xl" : "text-sm"}>{t("inGame", { list: list.join(" · ") })}</p>;
}

/** Morning news, the day's verdict, or the winner: a coloured banner with Kassa's words. */
export function MafiaOutcome({ game, nameOf, large }: { game: MafiaPublicView; nameOf: (id: string) => string; large?: boolean }) {
  const t = useTranslations("mafia");
  const locale = useLocale();
  const fmt = (n: number) => formatNumber(n, locale);
  let tone = "bg-chair text-ink";
  let title = "";
  let body = "";
  let extra: React.ReactNode = null;
  if (game.phase === "final" && game.final) {
    const village = game.final.winner === "village";
    tone = village ? "bg-chair text-ink" : "bg-tomato text-cream";
    title = t(`final.${game.final.winner}`);
    body = t(village ? "final.villageBody" : "final.mafiaBody");
  } else if (game.phase === "morning" || game.phase === "day") {
    const n = game.lastNight;
    if (n?.saved && n.target) {
      title = t("morning.savedTitle");
      body = t("morning.savedBody", { name: nameOf(n.target) });
    } else if (n?.killed) {
      tone = "bg-tomato text-cream";
      title = t("morning.killedTitle");
      body = t("morning.killedBody", { name: nameOf(n.killed) });
    } else {
      title = t("morning.quietTitle");
      body = t("morning.quietBody");
    }
  } else if (game.phase === "verdict" && game.lastDay) {
    const d = game.lastDay;
    if (d.exiled) {
      tone = d.exiledWasMafia ? "bg-chair text-ink" : "bg-tomato text-cream";
      title = t(d.exiledWasMafia ? "verdict.mafiaTitle" : "verdict.innocentTitle", { name: nameOf(d.exiled) });
      body = t(d.exiledWasMafia ? "verdict.mafiaBody" : "verdict.innocentBody");
    } else {
      tone = "bg-paper text-ink";
      title = t("verdict.noneTitle");
      body = t("verdict.noneBody");
    }
    const rows = Object.entries(d.tally).sort((a, b) => b[1] - a[1]);
    extra = (
      <ul className={`flex flex-wrap gap-2 ${large ? "text-2xl" : "text-sm"}`} data-testid="mafia-tally">
        {rows.map(([id, n]) => (
          <li key={id} className="rounded-full border-2 border-current px-3 py-0.5 font-bold">
            {t("tally", { name: nameOf(id), n: fmt(n) })}
          </li>
        ))}
        {d.skips > 0 && <li className="rounded-full border-2 border-current px-3 py-0.5 font-bold">{t("skips", { n: fmt(d.skips) })}</li>}
      </ul>
    );
  } else return null;
  return (
    <section className={`anim-pop flex flex-col gap-2 rounded-[24px] border-2 border-ink ${large ? "p-8" : "p-5"} ${tone}`} data-testid="mafia-outcome" role="status">
      <h3 className={`display-text leading-tight ${large ? "text-6xl" : "text-4xl"}`}>{title}</h3>
      <p className={large ? "text-3xl" : "text-lg"}>{body}</p>
      {extra}
    </section>
  );
}

/** "نقاطك بهالجولة": one row per reason, then the total in sunflower (as in the design). */
export function PointsLog({ log, nameOf, total }: { log: PointEntry[]; nameOf: (id: string) => string; total: number }) {
  const t = useTranslations("mafia");
  const locale = useLocale();
  return (
    <section className="flex flex-col gap-2" aria-labelledby="points-title" data-testid="points-log">
      <h3 id="points-title" className="font-bold">
        {t("final.yourPoints")}
      </h3>
      <ul className="flex flex-col gap-2">
        {log.map((e, i) => (
          <li key={i} className="flex items-center justify-between gap-2 rounded-[14px] bg-cream/10 px-4 py-3 ring-1 ring-cream/30">
            <span>{t(`reason.${e.reason}`, { n: formatNumber(e.round, locale), name: e.target ? nameOf(e.target) : "" })}</span>
            <span className="display-text text-sunflower">{formatPoints(e.points, locale)}</span>
          </li>
        ))}
      </ul>
      <p className="flex items-center justify-between rounded-[16px] bg-sunflower px-4 py-3 text-ink">
        <span className="font-bold">{t("final.total")}</span>
        <span className="display-text text-3xl" data-testid="mafia-total">
          {formatNumber(total, locale)}
        </span>
      </p>
    </section>
  );
}
