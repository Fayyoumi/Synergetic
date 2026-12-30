"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Kassa } from "@/components/Kassa";
import { Button } from "@/components/ui";
import { remoteActions, REMOTE_TOKEN, type RemoteAction } from "@/lib/game/remote";
import type { GameView } from "@/lib/rooms/game";

const GAME_KEY: Record<GameView["kind"], string> = {
  trivia_team: "teamTrivia",
  charades: "charades",
  who_among_us: "whoAmongUs",
  mafia: "mafia",
  know_me: "knowMe",
  bluff: "bluff",
  who_wrote: "whoWrote",
};

type State = { status: "pairing" } | { status: "error"; error: string } | { status: "ready"; game: GameView };

async function getGame(code: string): Promise<{ ok: true; game: GameView } | { ok: false; error: string }> {
  return fetch(`/api/rooms/${code}/game`, { cache: "no-store" })
    .then((r) => r.json())
    .catch(() => ({ ok: false, error: "server_error" }));
}

/**
 * The host's phone remote: big buttons for the game flow (start, next, back to the lobby),
 * the same moves as the TV's host screen. It follows the game by polling while visible.
 */
export function RemoteScreen({ code }: { code: string }) {
  const t = useTranslations("remote");
  const tg = useTranslations("play.games");
  const locale = useLocale();
  const [state, setState] = useState<State>({ status: "pairing" });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    const token = new URLSearchParams(window.location.search).get("t");
    const refresh = () =>
      getGame(code).then((r) => {
        if (!alive) return;
        if (r.ok) setState({ status: "ready", game: r.game });
        else setState({ status: "error", error: r.error });
      });
    void import("@/lib/supabase/session")
      .then(({ ensureGuestSession }) => ensureGuestSession())
      .then(async () => {
        if (token && REMOTE_TOKEN.test(token)) {
          const r = await fetch(`/api/rooms/${code}/remote`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ token }),
          })
            .then((x) => x.json())
            .catch(() => null);
          // The code works once: drop it from the address either way.
          window.history.replaceState(null, "", window.location.pathname);
          if (!r?.ok && alive) {
            setState({ status: "error", error: r?.error ?? "server_error" });
            return;
          }
        }
        await refresh();
        timer = setInterval(() => {
          if (document.visibilityState === "visible") void refresh();
        }, 1500);
      });
    return () => {
      alive = false;
      if (timer) clearInterval(timer);
    };
  }, [code]);

  const send = async (action: RemoteAction) => {
    setBusy(true);
    setFailed(null);
    const cmd = action === "start" ? { action, locale: locale === "en" ? "en" : "ar" } : { action };
    const r = await fetch(`/api/rooms/${code}/game`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(cmd),
    })
      .then((x) => x.json())
      .catch(() => null);
    setBusy(false);
    if (r?.ok) setState({ status: "ready", game: r.game });
    else setFailed(r?.error === "need_players" || r?.error === "need_two_teams" ? t("needPlayers") : t("notNow"));
  };

  if (state.status === "pairing") return <p className="text-muted">{t("pairing")}</p>;
  if (state.status === "error") {
    return (
      <div className="flex flex-col items-center gap-3 text-center" data-testid="remote-error">
        <Kassa mood="sad" size={110} />
        <p role="alert" className="text-lg font-bold">
          {state.error === "remote_invalid" ? t("invalid") : state.error === "ended" || state.error === "not_found" ? t("ended") : t("notPaired")}
        </p>
      </div>
    );
  }

  const { game } = state;
  const actions = remoteActions(game.kind, game.phase);
  const label: Record<RemoteAction, string> = { start: t("start"), advance: t("advance"), begin: t("begin"), lobby: t("lobby") };
  const status = game.phase === "lobby" ? t("phaseLobby") : game.phase === "final" ? t("phaseFinal") : t("phasePlaying");
  return (
    <div className="flex flex-1 flex-col gap-4" data-testid="remote" data-kind={game.kind} data-phase={game.phase}>
      <div className="flex items-center gap-3 rounded-[20px] ink-border bg-paper p-3">
        <Kassa mood="cheeky" size={64} animated={false} />
        <div className="flex flex-col">
          <span className="display-text text-2xl">{tg(`${GAME_KEY[game.kind]}.name`)}</span>
          <span className="font-semibold">
            {status} · <span dir="ltr">{code}</span>
          </span>
        </div>
      </div>
      <p className="text-muted">{t("hint")}</p>
      <div className="flex flex-1 flex-col justify-center gap-3">
        {actions.length === 0 && (
          <p className="text-center text-lg font-semibold" data-testid="remote-wait">
            {t("waiting")}
          </p>
        )}
        {actions.map((a) => (
          <Button key={a} tone={a === "lobby" ? "paper" : "sunflower"} size="xl" block disabled={busy} onClick={() => void send(a)} data-testid={`remote-${a}`}>
            {label[a]}
          </Button>
        ))}
        {failed && (
          <p role="alert" className="text-center font-semibold text-tomato">
            {failed}
          </p>
        )}
      </div>
      <p className="text-sm text-muted">{t("tvOnly")}</p>
    </div>
  );
}
