"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Chip } from "@/components/Chip";
import { Kassa } from "@/components/Kassa";
import { Confetti } from "@/components/fx/Confetti";
import { Button } from "@/components/ui";
import { formatNumber } from "@/lib/i18n/digits";
import type { MafiaRole, Note } from "@/lib/game/mafia";
import type { Seat } from "@/lib/rooms/api";
import type { MafiaPublicView, SecretView } from "@/lib/rooms/game";
import { useQuestionCountdown } from "@/lib/rooms/useRoomGame";
import { MafiaOutcome, PhaseChip, PointsLog, RolesInGame } from "./MafiaParts";

type MafiaSecret = Extract<SecretView, { kind: "mafia_role" }>;

type Props = {
  game: MafiaPublicView;
  mySeatId: string;
  seats: Seat[];
  secret: SecretView | null;
  offset: number;
  onReady: () => Promise<void>;
  /** Asks the server for this player's role if it hasn't arrived (missed broadcast). */
  onNeedSecret: () => void;
  onAct: (phase: "night" | "day", target: string | null) => Promise<boolean>;
  onTimeUp: () => void;
};

/** One choice from a list of players (plus "no one"), then a confirm button. */
function PickList({
  options,
  nameOf,
  noOneLabel,
  confirmLabel,
  onConfirm,
  testPrefix,
}: {
  options: string[];
  nameOf: (id: string) => string;
  noOneLabel: string;
  confirmLabel: string;
  onConfirm: (target: string | null) => void;
  testPrefix: string;
}) {
  const t = useTranslations("mafia");
  const [pick, setPick] = useState<string | null | undefined>(undefined);
  const item = (id: string | null, label: string) => {
    const on = pick === id;
    return (
      <li key={id ?? "none"}>
        <button
          type="button"
          aria-pressed={on}
          onClick={() => setPick(id)}
          className={`flex min-h-14 w-full items-center gap-3 rounded-[18px] px-4 text-start text-lg font-bold text-ink ${on ? "bg-sunflower ink-border-thick" : "bg-cream ink-border"}`}
          data-testid={`${testPrefix}-${id ? nameOf(id) : "none"}`}
        >
          {id && (
            <span className="display-text flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-paper" aria-hidden="true">
              {label.trim().charAt(0)}
            </span>
          )}
          <span className="flex-1">{label}</span>
        </button>
      </li>
    );
  };
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2">
        {options.map((id) => item(id, nameOf(id)))}
        {item(null, noOneLabel)}
      </ul>
      <Button tone="tomato" size="xl" block disabled={pick === undefined} onClick={() => pick !== undefined && onConfirm(pick)} data-testid={`${testPrefix}-confirm`}>
        {pick === undefined ? t("chooseFirst") : confirmLabel}
      </Button>
    </div>
  );
}

function NoteLine({ note, nameOf }: { note: Note; nameOf: (id: string) => string }) {
  const t = useTranslations("mafia.note");
  const locale = useLocale();
  const n = formatNumber(note.round, locale);
  const text =
    note.kind === "check"
      ? t(note.isMafia ? "checkYes" : "checkNo", { n, name: nameOf(note.target) })
      : note.kind === "watch"
        ? t(note.wentOut ? "watchOut" : "watchIn", { n, name: nameOf(note.target) })
        : t("rumour", { n, a: nameOf(note.pair[0]), b: nameOf(note.pair[1]) });
  const alarm = (note.kind === "check" && note.isMafia) || note.kind === "rumour";
  return (
    <li className={`rounded-[14px] border-2 border-ink px-3 py-2 font-bold ${alarm ? "bg-tomato text-cream" : "bg-cream text-ink"}`} data-testid="mafia-note">
      {text}
    </li>
  );
}

/** The role card from the design: sunflower, role name in Lalezar, team chip, what you do. */
function RoleCard({ role, partners, nameOf }: { role: MafiaRole; partners: string[]; nameOf: (id: string) => string }) {
  const t = useTranslations("mafia");
  const team = role === "mafia" ? "mafia" : "village";
  return (
    <section className={`flex flex-col gap-3 rounded-[24px] p-6 ${role === "mafia" ? "bg-tomato text-cream" : "bg-sunflower text-ink"}`} data-testid="role-card" data-role={role}>
      <span className={`self-start rounded-full px-3 py-1 text-sm font-bold ${role === "mafia" ? "bg-ink text-cream" : "bg-ink text-sunflower"}`}>{t(`teams.${team}`)}</span>
      <h2 className="display-text text-6xl leading-tight">{t(`roles.${role}.name`)}</h2>
      <p className="text-lg leading-relaxed">{t(`roles.${role}.desc`)}</p>
      {partners.length > 0 && <p className="font-bold">{t("partners", { names: partners.map(nameOf).join(t("listSep")) })}</p>}
    </section>
  );
}

/** Phone controller for Mafia. Your role, choices and what you learn stay on your phone only. */
export function PhoneMafia({ game, mySeatId, seats, secret, offset, onReady, onNeedSecret, onAct, onTimeUp }: Props) {
  const t = useTranslations("mafia");
  const locale = useLocale();
  const fmt = (n: number) => formatNumber(n, locale);
  const nameOf = (id: string) => seats.find((s) => s.id === id)?.name ?? "?";
  const [revealed, setRevealed] = useState(false);
  const [sent, setSent] = useState<{ key: string; target: string | null } | null>(null);
  const active = game.phase === "night" || game.phase === "day";
  const seconds = useQuestionCountdown(
    game.startedAt,
    offset,
    active,
    () => setTimeout(onTimeUp, 300 + Math.random() * 1200),
    game.phase === "day" ? game.daySeconds : game.nightSeconds,
  );
  const me = game.players.includes(mySeatId);
  const mine = secret?.kind === "mafia_role" ? (secret as MafiaSecret) : null;
  const alive = !!game.alive[mySeatId];
  const missing = me && !mine && game.phase !== "final";
  const need = useRef(onNeedSecret);
  useEffect(() => {
    need.current = onNeedSecret;
  });
  useEffect(() => {
    if (!missing) return;
    const id = setTimeout(() => need.current(), 800);
    return () => clearTimeout(id);
  }, [missing, game.phase, game.round]);
  const dark = game.phase !== "day" && game.phase !== "morning";
  const shell = `-mx-5 flex flex-1 flex-col gap-4 px-5 py-4 ${dark ? "bg-ink text-cream" : "bg-sunflower text-ink"}`;

  const header = (
    <div className="flex items-center justify-between gap-2">
      <h2 className="display-text text-3xl">{t("title")}</h2>
      <div className="flex items-center gap-2">
        {active && (
          <Chip tone={dark ? "sunflower" : "ink"} data-testid="mafia-seconds">
            {t("host.seconds", { s: fmt(seconds) })}
          </Chip>
        )}
        <PhaseChip phase={game.phase} round={game.round} />
      </div>
    </div>
  );

  if (!me) {
    return (
      <div className={shell} data-testid="phone-mafia" data-phase={game.phase}>
        {header}
        <p className="rounded-[18px] border-2 border-cream p-4 text-lg">{t("watching")}</p>
      </div>
    );
  }

  if (game.phase === "final" && game.final) {
    const mineFinal = game.final.players.find((p) => p.seatId === mySeatId);
    const won = mineFinal?.team === game.final.winner;
    return (
      <div className={shell} data-testid="phone-mafia" data-phase="final">
        {won && <Confetti />}
        {header}
        <MafiaOutcome game={game} nameOf={nameOf} />
        {mineFinal && (
          <>
            <p className="text-lg font-bold">{t("final.yourRole", { role: t(`roles.${mineFinal.role}.name`) })}</p>
            <PointsLog log={mineFinal.log} nameOf={nameOf} total={mineFinal.points} />
          </>
        )}
      </div>
    );
  }

  if (game.phase === "roles") {
    const ready = game.ready.includes(mySeatId);
    return (
      <div className={shell} data-testid="phone-mafia" data-phase="roles">
        {header}
        {ready ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
            <Kassa mood="neutral" size={120} />
            <p className="text-lg" data-testid="mafia-waiting">
              {t("waitingReady", { done: fmt(game.ready.length), total: fmt(game.players.length) })}
            </p>
          </div>
        ) : !revealed || !mine ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
            <Kassa mood="cheeky" size={130} />
            <h3 className="display-text text-4xl">{t("revealTitle")}</h3>
            <p className="text-lg">{t("revealBody", { n: fmt(game.players.length) })}</p>
            <Button tone="sunflower" size="xl" block disabled={!mine} onClick={() => setRevealed(true)} data-testid="reveal-role">
              {t("revealButton")}
            </Button>
            <p className="text-sm">{t("onlyYou")}</p>
          </div>
        ) : (
          <>
            <RoleCard role={mine.role} partners={mine.partners} nameOf={nameOf} />
            <RolesInGame counts={game.roleCounts} />
            <div className="mt-auto">
              <Button
                tone="tomato"
                size="xl"
                block
                onClick={() => {
                  setRevealed(false);
                  void onReady();
                }}
                data-testid="hide-role"
              >
                {t("hideButton")}
              </Button>
            </div>
          </>
        )}
      </div>
    );
  }

  const notes = mine?.notes ?? [];
  const notesBlock = notes.length > 0 && (
    <section className="flex flex-col gap-2" aria-labelledby="mafia-notes">
      <h3 id="mafia-notes" className="font-bold">
        {t("notesTitle")}
      </h3>
      <ul className="flex flex-col gap-2">
        {[...notes].reverse().map((n, i) => (
          <NoteLine key={i} note={n} nameOf={nameOf} />
        ))}
      </ul>
    </section>
  );

  if (!alive) {
    return (
      <div className={shell} data-testid="phone-mafia" data-phase={game.phase} data-out="true">
        {header}
        {(game.phase === "morning" || game.phase === "verdict") && <MafiaOutcome game={game} nameOf={nameOf} />}
        <div className="flex flex-col items-center gap-3 rounded-[20px] border-2 border-current p-5 text-center" data-testid="mafia-out">
          <Kassa mood="sad" size={100} />
          <h3 className="display-text text-3xl">{t("outTitle")}</h3>
          <p>{t("outBody")}</p>
        </div>
      </div>
    );
  }

  if (game.phase === "night" || game.phase === "day") {
    const phase = game.phase;
    const key = `${phase}:${game.round}`;
    const done = game.acted.includes(mySeatId) || sent?.key === key || (mine?.myChoice?.phase === phase && mine.myChoice.round === game.round);
    const chosen = sent?.key === key ? sent.target : mine?.myChoice?.phase === phase && mine.myChoice.round === game.round ? mine.myChoice.target : undefined;
    const role = mine?.role ?? "villager";
    const living = game.players.filter((p) => game.alive[p]);
    const options =
      phase === "day"
        ? living.filter((p) => p !== mySeatId)
        : role === "mafia"
          ? living.filter((p) => p !== mySeatId && !(mine?.partners ?? []).includes(p))
          : role === "mukhtar"
            ? living.filter((p) => p !== mine?.lastProtected)
            : living.filter((p) => p !== mySeatId);
    const submit = async (target: string | null) => {
      const ok = await onAct(phase, target);
      if (ok) setSent({ key, target });
    };
    return (
      <div className={shell} data-testid="phone-mafia" data-phase={phase} data-role={phase === "night" ? role : undefined}>
        {header}
        {phase === "day" ? (
          <div>
            <h3 className="display-text text-4xl">{t("dayTitle")}</h3>
            <p>{t("dayBody")}</p>
          </div>
        ) : (
          <h3 className="display-text text-3xl" data-testid="night-ask">
            {t(`ask.${role}`)}
          </h3>
        )}
        {phase === "night" && (role === "villager" || role === "umm_arif") && <p className="text-sm">{t("hunchNote")}</p>}
        {phase === "night" && role === "mukhtar" && mine?.lastProtected && <p className="text-sm">{t("lastProtected", { name: nameOf(mine.lastProtected) })}</p>}
        {phase === "night" && role === "mafia" && mine && Object.keys(mine.partnerPicks).length > 0 && (
          <ul className="flex flex-col gap-1" data-testid="partner-picks">
            {Object.entries(mine.partnerPicks).map(([p, target]) => (
              <li key={p} className="rounded-[12px] bg-tomato px-3 py-1 font-bold text-cream">
                {target ? t("partnerPicked", { name: nameOf(p), target: nameOf(target) }) : t("partnerNone", { name: nameOf(p) })}
              </li>
            ))}
          </ul>
        )}
        {done ? (
          <p className="rounded-[18px] border-2 border-current p-4 text-lg font-bold" data-testid="mafia-chosen">
            {phase === "day" ? t("voted") : chosen ? t("chosen", { name: nameOf(chosen) }) : t("chosenNone")}
          </p>
        ) : (
          <PickList
            key={key}
            options={options}
            nameOf={nameOf}
            noOneLabel={phase === "day" ? t("skip") : t("noOne")}
            confirmLabel={phase === "day" ? t("vote") : t("confirm")}
            onConfirm={(target) => void submit(target)}
            testPrefix={phase === "day" ? "vote" : "pick"}
          />
        )}
        {notesBlock}
      </div>
    );
  }

  // morning / verdict
  return (
    <div className={shell} data-testid="phone-mafia" data-phase={game.phase}>
      {header}
      <MafiaOutcome game={game} nameOf={nameOf} />
      {notesBlock}
    </div>
  );
}
