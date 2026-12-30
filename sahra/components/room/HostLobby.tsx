"use client";

import { HostExpected } from "@/components/groups/HostExpected";
import { HostGroupPicker } from "@/components/groups/HostGroupPicker";
import { HostRemoteCard } from "@/components/remote/HostRemoteCard";
import { EmoteLayer } from "@/components/emotes/EmoteLayer";
import { HostEmotesToggle } from "@/components/emotes/HostEmotesToggle";
import { useFloaters } from "@/lib/emotes/useFloaters";
import { useShop } from "@/lib/shop/client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useKassa } from "@/lib/kassa/useKassa";
import { playSound } from "@/lib/sound";
import { SoundToggle } from "@/components/SoundToggle";
import { roomsApi } from "@/lib/rooms/client";
import QRCode from "qrcode";
import { useLocale, useTranslations } from "next-intl";
import { Kassa } from "@/components/Kassa";
import { Button, ButtonLink, SpeechBubble } from "@/components/ui";
import { WeddingLights } from "@/components/WeddingLights";
import { formatNumber, roomCode } from "@/lib/i18n/digits";
import { useRoomChannel } from "@/lib/realtime/useRoomChannel";
import {
  ROOM_GAMES,
  type RoomErrorCode,
  type RoomGame,
  type RoomMood,
  type RoomView,
} from "@/lib/rooms/api";
import { MoodPicker } from "./MoodPicker";
import { HostNightSummary } from "./NightSummary";
import { HostTrivia } from "@/components/trivia/HostTrivia";
import { HostCharades } from "@/components/charades/HostCharades";
import { HostWho } from "@/components/who/HostWho";
import { HostMafia } from "@/components/mafia/HostMafia";
import { HostKnowMe } from "@/components/knowme/HostKnowMe";
import { HostBluff } from "@/components/bluff/HostBluff";
import { HostWhoWrote } from "@/components/whoWrote/HostWhoWrote";
import type { GameErrorCode } from "@/lib/rooms/game";
import { gameApi } from "@/lib/rooms/client";
import { useRoomGame } from "@/lib/rooms/useRoomGame";
import { ConnToasts, PlayerList, SelfConnBanner } from "./Presence";

/** TV / laptop host screen: QR + code, live roster with connection status, game and mood. */
export function HostLobby({ code }: { code: string }) {
  const tg = useTranslations("hostGuide");
  const t = useTranslations("host");
  const tj = useTranslations("join");
  const tl = useTranslations("lobby");
  const tm = useTranslations("moods");
  const tc = useTranslations("common");
  const tconn = useTranslations("conn");
  const locale = useLocale();

  const [room, setRoom] = useState<RoomView | null>(null);
  const [error, setError] = useState<RoomErrorCode | null>(null);
  const [moodError, setMoodError] = useState<string | null>(null);
  const [qr, setQr] = useState<string>("");
  const [joinUrl, setJoinUrl] = useState("");
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [gameError, setGameError] = useState<GameErrorCode | null>(null);
  const [count, setCount] = useState<5 | 10 | 15>(10);
  const [difficulty, setDifficulty] = useState<"easy" | "mixed" | "hard">(
    "mixed",
  );
  const { game, setGame, onAnswered, offset, refresh } = useRoomGame(code);
  const tt = useTranslations("teams");
  const ts = useTranslations("setup");
  const tmf = useTranslations("mafia");
  const tkm = useTranslations("knowMe");
  const tbl = useTranslations("bluff");
  const tww = useTranslations("whoWrote");

  useEffect(() => {
    let alive = true;
    void roomsApi.get(code).then((r) => {
      if (!alive) return;
      if (r.ok) setRoom(r.room);
      else setError(r.error);
    });
    const url = `${window.location.origin}/join/${code}`;
    void QRCode.toString(url, {
      type: "svg",
      margin: 1,
      color: { dark: "#2B1B17", light: "#FFFFFF" },
    }).then((svg) => {
      if (!alive) return;
      setQr(svg);
      setJoinUrl(url);
    });
    return () => {
      alive = false;
    };
  }, [code]);

  const say = useKassa();
  // A soft chime whenever someone new sits down.
  const seatCount = room?.seats.length ?? 0;
  const lastCount = useRef(seatCount);
  useEffect(() => {
    if (seatCount > lastCount.current) playSound("join");
    lastCount.current = seatCount;
  }, [seatCount]);

  const seatIds = useMemo(() => room?.seats.map((s) => s.id) ?? [], [room]);
  const onRoom = useCallback(
    (r: Omit<RoomView, "role" | "mySeatId">) =>
      setRoom((prev) => (prev ? { ...prev, ...r } : prev)),
    [],
  );
  const floaters = useFloaters();
  const shop = useShop();
  const lights = shop?.equipped.theme === "theme_gold" ? "gold" : "classic";
  const { tracker, channelState } = useRoomChannel({
    onEmote: floaters.add,
    code,
    role: "host",
    seatId: null,
    seatIds,
    onRoom,
    onState: setGame,
    onAnswered,
    // Catch up on anything missed while not subscribed.
    onSubscribed: () => {
      void roomsApi.get(code).then((r) => r.ok && setRoom(r.room));
      void refresh();
    },
  });

  // (The React Compiler memoizes these; no manual useCallback needed.)
  const command = async (cmd: Parameters<typeof gameApi.command>[1]) => {
    setBusy(true);
    setGameError(null);
    const r = await gameApi.command(code, cmd);
    setBusy(false);
    if (r.ok) setGame(r.game);
    else if (r.error !== "too_early" && r.error !== "conflict")
      setGameError(r.error);
    return r;
  };

  const refreshRoom = async () => {
    const r = await roomsApi.get(code);
    if (r.ok) setRoom(r.room);
  };

  const act = async (action: Parameters<typeof roomsApi.host>[1]) => {
    const r = await roomsApi.host(code, action);
    if (r.ok) setRoom(r.room);
    return r;
  };

  const onMood = async (mood: RoomMood, roastConfirmed: boolean) => {
    setMoodError(null);
    const r = await act({ action: "mood", mood, roastConfirmed });
    if (!r.ok) {
      setMoodError(
        r.error === "roast_unconfirmed"
          ? tm("roastNeedsConfirm")
          : r.error === "minor_seated"
            ? tm("minorSeated")
            : null,
      );
    }
  };

  if (
    error === "not_host" ||
    room?.role === "player" ||
    room?.role === "visitor"
  ) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-6 p-10 text-center">
        <Kassa mood="shocked" size={160} label={tc("kassa")} />
        <p className="display-text text-4xl">{t("notHost")}</p>
        <ButtonLink href={`/join/${code}`} tone="sunflower" size="xl">
          {t("joinInstead")}
        </ButtonLink>
      </div>
    );
  }
  if (error) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-6 p-10 text-center">
        <Kassa mood="sad" size={160} label={tc("kassa")} />
        <p className="display-text text-4xl">
          {tj(
            `errors.${error === "ended" || error === "not_found" ? error : "generic"}`,
          )}
        </p>
        <ButtonLink href="/play/group" tone="sunflower" size="lg">
          {tc("back")}
        </ButtonLink>
      </div>
    );
  }
  if (!room)
    return (
      <p className="p-10 text-center text-2xl text-muted">{tc("loading")}</p>
    );

  if (room.status === "ended") return <HostNightSummary code={room.code} />;

  if (game && game.phase !== "lobby") {
    return (
      <div className="flex min-h-screen flex-col">
        <WeddingLights variant="wide" palette={lights} />
        <ConnToasts tracker={tracker} seats={room.seats} large />
        <EmoteLayer
          floaters={floaters.floaters}
          seats={room.seats}
          variant="tv"
        />
        <div className="flex items-center gap-4 px-10">
          <div className="flex-1">
            <SelfConnBanner state={channelState} />
          </div>
          <HostEmotesToggle
            enabled={room.emotesEnabled}
            onChange={(enabled) => void act({ action: "emotes", enabled })}
          />
          <SoundToggle large />
        </div>
        {/* For tests and support: which game and phase this screen shows. */}
        <span hidden data-testid="room-phase" data-kind={game.kind} data-phase={(game as { phase: string }).phase} />
        {game.kind === "who_wrote" ? (
          <HostWhoWrote
            game={game}
            seats={room.seats}
            tracker={tracker}
            offset={offset}
            busy={busy}
            onCommand={(action) => void command({ action })}
            onTimeUp={() =>
              void command({ action: "timeup", index: game.stage })
            }
            onEnd={() => void act({ action: "end" })}
          />
        ) : game.kind === "bluff" ? (
          <HostBluff
            game={game}
            seats={room.seats}
            tracker={tracker}
            offset={offset}
            busy={busy}
            onCommand={(action) => void command({ action })}
            onTimeUp={() =>
              void command({ action: "timeup", index: game.index })
            }
            onEnd={() => void act({ action: "end" })}
          />
        ) : game.kind === "know_me" ? (
          <HostKnowMe
            game={game}
            seats={room.seats}
            tracker={tracker}
            offset={offset}
            busy={busy}
            onCommand={(action) => void command({ action })}
            onTimeUp={() =>
              void command({ action: "timeup", index: game.index })
            }
            onEnd={() => void act({ action: "end" })}
          />
        ) : game.kind === "mafia" ? (
          <HostMafia
            game={game}
            seats={room.seats}
            tracker={tracker}
            offset={offset}
            busy={busy}
            onCommand={(action) => void command({ action })}
            onTimeUp={() =>
              void command({ action: "timeup", index: game.round })
            }
            onEnd={() => void act({ action: "end" })}
          />
        ) : game.kind === "who_among_us" ? (
          <HostWho
            mood={room.mood}
            game={game}
            seats={room.seats}
            tracker={tracker}
            offset={offset}
            busy={busy}
            onCommand={(action) => void command({ action })}
            onTimeUp={() =>
              void command({ action: "timeup", index: game.index })
            }
            onEnd={() => void act({ action: "end" })}
          />
        ) : game.kind === "charades" ? (
          <HostCharades
            mood={room.mood}
            game={game}
            seats={room.seats}
            tracker={tracker}
            offset={offset}
            busy={busy}
            onCommand={(action) => void command({ action })}
            onTimeUp={() =>
              void command({ action: "timeup", index: game.turn })
            }
            onEnd={() => void act({ action: "end" })}
          />
        ) : (
          <HostTrivia
            mood={room.mood}
            game={game}
            seats={room.seats}
            tracker={tracker}
            offset={offset}
            busy={busy}
            onAdvance={() => void command({ action: "advance" })}
            onTimeUp={() =>
              void command({ action: "timeup", index: game.index })
            }
            onLobby={() => void command({ action: "lobby" })}
            onEnd={() => void act({ action: "end" })}
          />
        )}
      </div>
    );
  }

  const playerCount = formatNumber(room.seats.length, locale);
  const displayCode = roomCode(room.code);
  const teamGame = room.game === "trivia_team" || room.game === "charades";
  const canStart =
    (teamGame && room.seats.length >= 2) ||
    (room.game === "who_among_us" && room.seats.length >= 3) ||
    (room.game === "mafia" &&
      room.seats.length >= 5 &&
      room.seats.length <= 12) ||
    ((room.game === "know_me" ||
      room.game === "bluff" ||
      room.game === "who_wrote") &&
      room.seats.length >= 3);

  return (
    <div className="flex min-h-screen flex-col">
      <WeddingLights variant="wide" palette={lights} />
      <ConnToasts tracker={tracker} seats={room.seats} large />
      <EmoteLayer
        floaters={floaters.floaters}
        seats={room.seats}
        variant="tv"
      />
      <div className="grid flex-1 grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-8 px-10 pb-8">
        {/* Join panel */}
        <section className="flex flex-col items-center gap-4 rounded-[28px] ink-border-thick bg-paper p-8 text-center">
          <h2 className="display-text text-4xl">{t("scanToJoin")}</h2>
          <div
            className="aspect-square w-full max-w-[340px] rounded-[20px] ink-border bg-paper p-3 [&_svg]:h-full [&_svg]:w-full"
            role="img"
            aria-label={t("scanToJoin")}
            dangerouslySetInnerHTML={{ __html: qr }}
          />
          <p className="text-xl font-semibold">{t("code")}</p>
          <p
            dir="ltr"
            lang="en"
            className="display-text text-8xl tracking-[0.2em] text-tomato"
            aria-label={t("codeAria", {
              code: displayCode.split("").join(" "),
            })}
            data-testid="room-code"
          >
            {displayCode}
          </p>
          <p className="text-lg text-muted" dir="auto">
            {t("orGoTo", {
              url: joinUrl
                .replace(/^https?:\/\//, "")
                .replace(/\/join\/\d+$/, "/join"),
            })}
          </p>
        </section>

        {/* Room panel */}
        <section className="flex min-w-0 flex-col gap-6">
          <div className="flex items-end gap-4">
            <Kassa
              mood="cheeky"
              size={130}
              label={tc("kassa")}
              className="shrink-0"
            />
            <SpeechBubble className="text-2xl">
              {say("lobby_welcome", room.mood, room.seats.length, {
                name: room.seats[room.seats.length - 1]?.name,
              })}
            </SpeechBubble>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex-1">
              <SelfConnBanner state={channelState} />
            </div>
            <SoundToggle large />
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="display-text text-4xl">
                {t("players", { count: playerCount })}
              </h2>
              <p className="text-lg text-muted">{tconn("fairPlay")}</p>
            </div>
            {room.seats.length ? (
              <PlayerList
                seats={room.seats}
                tracker={tracker}
                showIncidents
                large
                onRemove={(s) => void act({ action: "remove", seatId: s.id })}
                renderExtra={
                  teamGame
                    ? (s) => (
                        <button
                          type="button"
                          data-testid={`team-toggle-${s.name}`}
                          aria-label={`${t("teamTap")}: ${s.name}`}
                          onClick={async () => {
                            await command({
                              action: "team",
                              seatId: s.id,
                              team: s.team === 1 ? 2 : 1,
                            });
                            await refreshRoom();
                          }}
                          className={`min-h-11 min-w-11 shrink-0 rounded-full ink-border px-3 text-lg font-bold ${
                            s.team === 1
                              ? "bg-tomato text-cream"
                              : s.team === 2
                                ? "bg-chair text-ink"
                                : "bg-cream text-muted"
                          }`}
                        >
                          {s.team ? tt(`short${s.team}`) : tt("none")}
                        </button>
                      )
                    : undefined
                }
              />
            ) : (
              <p className="rounded-[20px] ink-border bg-paper p-6 text-2xl">
                {tl("noPlayers")}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <h2 className="display-text text-3xl">{t("chooseGame")}</h2>
            <div className="grid grid-cols-3 gap-3" role="radiogroup">
              {ROOM_GAMES.map((g: RoomGame) => (
                <button
                  key={g}
                  type="button"
                  role="radio"
                  aria-checked={room.game === g}
                  onClick={() => void act({ action: "game", game: g })}
                  className={`display-text min-h-16 rounded-[20px] px-3 text-2xl ${
                    room.game === g
                      ? "bg-sunflower ink-border-thick"
                      : "bg-paper ink-border"
                  }`}
                >
                  {t(`games.${g}`)}
                </button>
              ))}
            </div>
          </div>

          <HostGroupPicker group={room.group} onPick={(groupId) => void act({ action: "group", groupId })} />
          <HostExpected code={code} groupId={room.group?.id ?? null} seats={room.seats.length} />

          <HostRemoteCard
            code={code}
            paired={room.remotePaired}
            onOpen={async () => {
              const r = await act({ action: "remote_open" });
              return r.ok ? (r.remoteToken ?? null) : null;
            }}
            onStop={() => void act({ action: "remote_stop" })}
          />

          <div className="flex flex-col gap-3">
            <h2 className="display-text text-3xl">{t("chooseMood")}</h2>
            <MoodPicker mood={room.mood} onChange={onMood} error={moodError} />
            <div>
              <HostEmotesToggle
                enabled={room.emotesEnabled}
                onChange={(enabled) => void act({ action: "emotes", enabled })}
              />
            </div>
          </div>

          {teamGame && (
            <div className="flex flex-wrap items-center gap-3">
              <span className="display-text text-2xl">{t("settings")}</span>
              {room.game === "trivia_team" &&
                ([5, 10, 15] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={count === n}
                    onClick={() => setCount(n)}
                    className={`min-h-11 rounded-full px-4 text-lg font-bold ${count === n ? "bg-sunflower ink-border-thick" : "bg-paper ink-border"}`}
                  >
                    {t("count", { count: formatNumber(n, locale) })}
                  </button>
                ))}
              {room.game === "trivia_team" &&
                (["easy", "mixed", "hard"] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={difficulty === d}
                    onClick={() => setDifficulty(d)}
                    className={`min-h-11 rounded-full px-4 text-lg font-bold ${difficulty === d ? "bg-sunflower ink-border-thick" : "bg-paper ink-border"}`}
                  >
                    {ts(
                      d === "easy"
                        ? "diffEasy"
                        : d === "mixed"
                          ? "diffMixed"
                          : "diffHard",
                    )}
                  </button>
                ))}
              <Button
                tone="paper"
                size="md"
                onClick={async () => {
                  await command({ action: "balance" });
                  await refreshRoom();
                }}
              >
                {t("balance")}
              </Button>
            </div>
          )}
          {gameError && (
            <p role="alert" className="text-xl font-bold text-tomato">
              {room.game === "mafia" &&
              (gameError === "need_players" || gameError === "too_many_players")
                ? tmf("host.needFive")
                : room.game === "who_wrote" &&
                    (gameError === "need_players" ||
                      gameError === "no_questions")
                  ? tww(
                      gameError === "need_players"
                        ? "needPlayers"
                        : "noQuestions",
                    )
                  : room.game === "bluff" &&
                      (gameError === "need_players" ||
                        gameError === "no_questions")
                    ? tbl(
                        gameError === "need_players"
                          ? "needPlayers"
                          : "noQuestions",
                      )
                    : room.game === "know_me" &&
                        (gameError === "need_players" ||
                          gameError === "no_questions")
                      ? tkm(
                          gameError === "need_players"
                            ? "needPlayers"
                            : "noQuestions",
                        )
                      : t(
                          `errors.${gameError === "need_two_teams" || gameError === "no_questions" || gameError === "no_words" || gameError === "need_players" || gameError === "no_rounds" ? gameError : "generic"}`,
                        )}
            </p>
          )}

          <div className="mt-auto flex items-center gap-4">
            <Button
              tone="tomato"
              size="xl"
              className="flex-1"
              disabled={!canStart || busy}
              onClick={() =>
                void command({
                  action: "start",
                  count,
                  difficulty,
                  locale: locale === "en" ? "en" : "ar",
                })
              }
              data-testid="host-start"
            >
              {t("start")}
            </Button>
            {confirmEnd ? (
              <>
                <Button
                  tone="ink"
                  size="lg"
                  onClick={() => void act({ action: "end" })}
                >
                  {t("end")}
                </Button>
                <Button
                  tone="paper"
                  size="lg"
                  onClick={() => setConfirmEnd(false)}
                >
                  {tc("cancel")}
                </Button>
              </>
            ) : (
              <Button
                tone="paper"
                size="lg"
                onClick={() => setConfirmEnd(true)}
              >
                {t("end")}
              </Button>
            )}
          </div>
          <ButtonLink href="/host-guide" target="_blank" tone="paper" size="md" className="self-start" data-testid="host-guide-link">
            {tg("guideLink")}
          </ButtonLink>
          {room.game === "who_among_us" && room.seats.length < 3 && (
            <p className="text-lg text-muted">{t("errors.need_players")}</p>
          )}
          {room.game === "bluff" && room.seats.length < 3 && (
            <p className="text-lg text-muted">{tbl("needPlayers")}</p>
          )}
          {room.game === "bluff" && <p className="text-lg">{tbl("rules")}</p>}
          {room.game === "who_wrote" && room.seats.length < 3 && (
            <p className="text-lg text-muted">{tww("needPlayers")}</p>
          )}
          {room.game === "who_wrote" && (
            <p className="text-lg">{tww("rules")}</p>
          )}
          {room.game === "know_me" && room.seats.length < 3 && (
            <p className="text-lg text-muted">{tkm("needPlayers")}</p>
          )}
          {room.game === "know_me" && <p className="text-lg">{tkm("rules")}</p>}
          {room.game === "mafia" &&
            (room.seats.length < 5 || room.seats.length > 12) && (
              <p className="text-lg text-muted" data-testid="mafia-need">
                {tmf("host.needFive")}
              </p>
            )}
          {teamGame && room.seats.length < 2 && (
            <p className="text-lg text-muted">{t("needPlayers")}</p>
          )}
        </section>
      </div>
    </div>
  );
}
