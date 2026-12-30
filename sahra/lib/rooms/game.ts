import { z } from "zod";
import type { Team } from "@/lib/game/teamTrivia";
import type { DayOutcome, MafiaPhase, MafiaRole, NightOutcome, Note, PointEntry, Team as MafiaTeam } from "@/lib/game/mafia";

/** Public team-trivia state, as broadcast to the host screen and phones. Never contains an answer before the reveal. */
export type TeamPublicView = {
  v: 1;
  kind: "trivia_team";
  phase: "lobby" | "question" | "reveal" | "scoreboard" | "final";
  index: number;
  total: number;
  settings: { count: number; difficulty: "easy" | "mixed" | "hard" };
  question: {
    category: string;
    difficulty: "easy" | "medium" | "hard" | "legend";
    lang: "ar" | "en";
    question: string;
    /** In display order (the same for everyone). */
    options: string[];
    /** Picture questions: the image and its credit. */
    image: { url: string; credit: string } | null;
    startedAt: number;
  } | null;
  /** Seats that answered the current question (not what they answered). */
  answered: string[];
  players: Record<string, { team: Team; points: number }>;
  teamScores: Record<Team, number>;
  reveal: {
    correctChoice: number;
    perSeat: Record<string, { choice: number | null; correct: boolean; points: number; base: number; speed: number; streak: number }>;
    teamPoints: Record<Team, number>;
  } | null;
  final: {
    winner: Team | null;
    standings: { seatId: string; team: Team; points: number; correct: number; bestStreak: number; xp: number; badges: string[] }[];
  } | null;
  serverNow: number;
};

/** Public charades state. Never contains the word being acted; skipped words stay hidden until the turn ends. */
export type CharadesPublicView = {
  v: 1;
  kind: "charades";
  phase: "lobby" | "turn_ready" | "turn_active" | "turn_summary" | "final";
  turn: number;
  totalTurns: number;
  round: number;
  roundsPerTeam: number;
  actingTeam: Team;
  actorSeatId: string | null;
  startedAt: number;
  turnSeconds: number;
  skipsLeft: number;
  canSteal: boolean;
  /** This turn's events. `word` is null for a skip until it's stolen or the turn ends. */
  log: { kind: "got" | "skip" | "steal"; word: string | null; points: number; team: Team | null }[];
  teams: Record<string, Team>;
  teamScores: Record<Team, number>;
  final: { winner: Team | null; players: { seatId: string; team: Team; points: number; xp: number }[] } | null;
  serverNow: number;
};

/** Public "Who among us?" state. During an answer round the author is never named until the reveal, and never if they vetoed. */
export type WhoPublicView = {
  v: 1;
  kind: "who_among_us";
  phase: "lobby" | "prompts_collect" | "vote_open" | "reveal" | "final";
  index: number;
  total: number;
  voteSeconds: number;
  startedAt: number;
  round: { kind: "trait" | "answer"; trait: string | null; prompt: string | null; answer: string | null } | null;
  players: string[];
  /** Who has voted this round (never for whom). */
  voted: string[];
  scores: Record<string, number>;
  result: {
    tally: Record<string, number>;
    top: string[];
    majorityVoters: string[];
    title: string | null;
    vetoed: boolean;
    /** Answer rounds only, after the reveal, unless vetoed. */
    authorSeatId: string | null;
  } | null;
  /** prompts_collect: how many prompts each player has answered or skipped. */
  promptProgress: Record<string, number>;
  promptTotal: number;
  titles: { seatId: string; title: string }[];
  final: { standings: { seatId: string; points: number; xp: number }[] } | null;
  serverNow: number;
};

/** Public Mafia state. Never contains anyone's role until the final; never says who chose whom at night. */
export type MafiaPublicView = {
  v: 1;
  kind: "mafia";
  phase: MafiaPhase;
  round: number;
  players: string[];
  alive: Record<string, boolean>;
  /** roles phase: who has seen their role. */
  ready: string[];
  /** night/day: who has made their choice (everyone chooses at night, so this reveals no role). */
  acted: string[];
  startedAt: number;
  nightSeconds: number;
  daySeconds: number;
  /** How many of each role are in this game (public, as at a real table). */
  roleCounts: Partial<Record<MafiaRole, number>>;
  lastNight: NightOutcome | null;
  lastDay: DayOutcome | null;
  final: { winner: MafiaTeam; players: { seatId: string; role: MafiaRole; team: MafiaTeam; alive: boolean; points: number; xp: number; log: PointEntry[] }[] } | null;
  serverNow: number;
};

/** Public "Do you know me?" state: who has picked (never what) until the reveal. */
export type KnowMePublicView = {
  v: 1;
  kind: "know_me";
  phase: "lobby" | "answer_open" | "reveal" | "final";
  index: number;
  total: number;
  answerSeconds: number;
  startedAt: number;
  players: string[];
  hotSeat: string | null;
  question: { text: string; options: string[] } | null;
  picked: string[];
  scores: Record<string, number>;
  result: { answer: number | null; guesses: Record<string, number>; correct: string[]; hotPoints: number } | null;
  final: { standings: { seatId: string; points: number; xp: number; rank: number }[]; bestKnown: { seatId: string; correct: number } | null } | null;
  serverNow: number;
};

/**
 * Public "True or made up?" state. While writing: who has written (never what). While picking:
 * the shuffled options as plain text, with nothing saying which is real or who wrote what.
 * At the reveal: the truth, the authors and who picked what.
 */
export type BluffPublicView = {
  v: 1;
  kind: "bluff";
  phase: "lobby" | "write_open" | "pick_open" | "reveal" | "final";
  index: number;
  total: number;
  writeSeconds: number;
  pickSeconds: number;
  startedAt: number;
  players: string[];
  fact: string | null;
  written: string[];
  options: string[];
  picked: string[];
  scores: Record<string, number>;
  result: {
    truth: number;
    options: { authors: string[]; decoy: boolean; pickers: string[] }[];
    truthPickers: string[];
    points: Record<string, number>;
  } | null;
  final: { standings: { seatId: string; points: number; xp: number; rank: number }[]; bestLiar: { seatId: string; fooled: number } | null } | null;
  serverNow: number;
};

/**
 * Public "Who wrote it?" state. While writing: who has written (never what). While guessing:
 * the answer on the card, with no author, and who is done (the author's "keep" counts, so
 * it never gives them away). At the reveal: the author, who guessed whom, and points,
 * unless the author skipped the card.
 */
export type WhoWrotePublicView = {
  v: 1;
  kind: "who_wrote";
  phase: "lobby" | "write_open" | "guess_open" | "reveal" | "final";
  stage: number;
  set: number;
  sets: number;
  card: number;
  cards: number;
  writeSeconds: number;
  guessSeconds: number;
  startedAt: number;
  players: string[];
  prompt: string | null;
  written: string[];
  /** The card's answer; null when its author skipped it. */
  answer: string | null;
  done: string[];
  scores: Record<string, number>;
  result: {
    vetoed: "before" | "after" | null;
    author: string | null;
    guesses: Record<string, string>;
    correct: string[];
    fooled: number;
    points: Record<string, number>;
  } | null;
  final: { standings: { seatId: string; points: number; xp: number; rank: number }[]; pokerFace: { seatId: string; fooled: number } | null } | null;
  serverNow: number;
};

export type GameView = TeamPublicView | CharadesPublicView | WhoPublicView | MafiaPublicView | KnowMePublicView | BluffPublicView | WhoWrotePublicView;

/** Private message for one player only (sent on their own channel). */
export type SecretView =
  | { kind: "charades_word"; turn: number; word: string; category: string; difficulty: 1 | 2 | 3; points: number }
  /** "Who among us?": the answer on screen is yours (only you can veto its reveal). */
  | { kind: "my_answer"; round: number }
  /** "Do you know me?": this player's pick this round (to re-sync after a refresh). */
  | { kind: "know_me_pick"; index: number; choice: number }
  /** "True or made up?": your fake this round, the options that are yours (you can't pick them), and your pick. */
  | { kind: "bluff_mine"; index: number; text: string | null; mine: number[]; pick: number | null }
  /** "Who wrote it?": your answer to this prompt, whether the card on screen is yours, and your guess. */
  | { kind: "who_wrote_mine"; stage: number; text: string | null; mine: boolean; guess: string | null }
  /** Mafia: your role, your partners (Mafia only), what you learned, and your current choice. */
  | {
      kind: "mafia_role";
      role: MafiaRole;
      partners: string[];
      notes: Note[];
      lastProtected: string | null;
      /** Mafia only: what each partner picked tonight. */
      partnerPicks: Record<string, string | null>;
      myChoice: { round: number; phase: "night" | "day"; target: string | null } | null;
    };

export const gameCommand = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("start"),
    count: z.union([z.literal(5), z.literal(10), z.literal(15)]).default(10),
    difficulty: z.enum(["easy", "mixed", "hard"]).default("mixed"),
    locale: z.enum(["ar", "en"]).default("ar"),
  }),
  z.object({ action: z.literal("advance") }),
  z.object({ action: z.literal("lobby") }),
  z.object({ action: z.literal("team"), seatId: z.uuid(), team: z.union([z.literal(1), z.literal(2)]) }),
  z.object({ action: z.literal("balance") }),
  /** Any member may ask for the reveal once the time is up (keeps the game moving if the host screen drops). */
  z.object({ action: z.literal("timeup"), index: z.number().int().min(0).max(49) }),
  // Charades: the host or the current actor.
  z.object({ action: z.literal("begin") }),
  z.object({ action: z.literal("got_it") }),
  z.object({ action: z.literal("skip") }),
  z.object({ action: z.literal("steal") }),
  // Who among us: the author of the answer on screen.
  z.object({ action: z.literal("veto") }),
  // Mafia: a player has seen their role.
  z.object({ action: z.literal("ready") }),
]);

/** Mafia: a night choice or a day vote (target null = no one / skip). */
export const mafiaActRequest = z.object({ round: z.number().int().min(1).max(50), phase: z.enum(["night", "day"]), target: z.uuid().nullable() });

/** "Do you know me?": a pick (the hot seat's answer, or a guess). */
export const bluffRequest = z.discriminatedUnion("action", [
  z.object({ action: z.literal("write"), index: z.number().int().min(0).max(49), text: z.string().min(1).max(80) }),
  z.object({ action: z.literal("pick"), index: z.number().int().min(0).max(49), choice: z.number().int().min(0).max(15) }),
]);
export type BluffRequest = z.infer<typeof bluffRequest>;
/** "Who wrote it?": write an answer, guess the author (the author sends their own seat to keep), or skip your own card. */
export const whoWroteRequest = z.discriminatedUnion("action", [
  z.object({ action: z.literal("write"), stage: z.number().int().min(1).max(99), text: z.string().min(1).max(120) }),
  z.object({ action: z.literal("guess"), stage: z.number().int().min(1).max(99), target: z.uuid() }),
  z.object({ action: z.literal("veto"), stage: z.number().int().min(1).max(99) }),
]);
export type WhoWroteRequest = z.infer<typeof whoWroteRequest>;
export const knowMePickRequest = z.object({ index: z.number().int().min(0).max(49), choice: z.number().int().min(0).max(3) });

export const voteRequest = z.object({ index: z.number().int().min(0).max(49), target: z.uuid() });

export const promptAnswerRequest = z.object({
  promptId: z.string().max(40),
  answer: z.string().trim().max(280).optional(),
  skip: z.boolean().default(false),
});

export type PromptItem = { id: string; text: string; status: "pending" | "answered" | "skipped" };
export type GameCommand = z.input<typeof gameCommand>;

export const answerRequest = z.object({
  index: z.number().int().min(0).max(49),
  choice: z.number().int().min(0).max(3),
  answeredAt: z.number().finite().nullable(),
});

export type GameErrorCode =
  | "unconfigured"
  | "unauthenticated"
  | "bad_request"
  | "not_found"
  | "ended"
  | "not_host"
  | "not_member"
  | "not_playing"
  | "wrong_phase"
  | "stale_question"
  | "too_early"
  | "need_two_teams"
  | "no_questions"
  | "already_answered"
  | "time_up"
  | "conflict"
  | "not_actor"
  | "no_skips"
  | "nothing_to_steal"
  | "no_words"
  | "need_players"
  | "no_rounds"
  | "not_author"
  | "self_vote"
  | "already_voted"
  | "already_picked"
  | "already_written"
  | "too_true"
  | "too_long"
  | "flagged"
  | "stale_round"
  | "dead"
  | "already_acted"
  | "bad_target"
  | "too_many_players"
  | "server_error";

export type GameResponse = { ok: true; game: GameView } | { ok: false; error: GameErrorCode };
