import { z } from "zod";

/**
 * Zod schemas for every seed content file in /content. The import script and
 * the unit tests both validate against these, so a bad seed never reaches the DB.
 */

export const LANGS = ["ar", "en"] as const;
export const lang = z.enum(LANGS);

/** Content status. Only "approved" is ever shown to players. */
export const contentStatus = z.enum(["draft", "approved", "retired"]);
export type ContentStatus = z.infer<typeof contentStatus>;

export const CATEGORIES = [
  "geo",
  "sport",
  "food",
  "hist",
  "sci",
  "tv",
  "lang",
  "flags",
  "logos",
  "music",
  "riddles",
  "maps",
] as const;
export const category = z.enum(CATEGORIES);
export type Category = z.infer<typeof category>;

/** Categories that need an image (uploaded in the admin) before a question can be approved. */
export const IMAGE_CATEGORIES: readonly Category[] = ["flags", "logos", "maps"];

export const QUESTION_IMAGE_PATH = z.string().regex(/^[0-9a-f-]{36}\.webp$/);

/** Why a question can't be approved for its picture: picture categories need an image, and every image its credit. */
export function imageIssue(q: { category: string; image_path?: string | null; image_credit?: string | null }): "needs_image" | "needs_credit" | null {
  if ((IMAGE_CATEGORIES as readonly string[]).includes(q.category) && !q.image_path) return "needs_image";
  if (q.image_path && !q.image_credit?.trim()) return "needs_credit";
  return null;
}

export const DIFFICULTIES = ["easy", "medium", "hard", "legend"] as const;
export const difficulty = z.enum(DIFFICULTIES);
export type Difficulty = z.infer<typeof difficulty>;

export const MOODS = ["family", "friends", "roast"] as const;
export const mood = z.enum(MOODS);
export type Mood = z.infer<typeof mood>;

const nonEmpty = z.string().trim().min(1);

export const questionSchema = z
  .object({
    id: z.string().regex(/^[a-z]+-\d{4}(-[a-z]{2})?$/, "id like geo-0001 or geo-0001-en"),
    lang,
    category,
    difficulty,
    country_tags: z.array(z.string().regex(/^[A-Z]{2}$/)).default([]),
    question: nonEmpty,
    options: z.array(nonEmpty).length(4),
    answer_index: z.number().int().min(0).max(3),
    explanation: z.string().trim().min(1).nullable().optional(),
    source_url: z.url().nullable().optional(),
    /** Set by the admin's image upload (never in seed files): `<uuid>.webp` in the question-images bucket. */
    image_path: QUESTION_IMAGE_PATH.nullable().optional(),
    image_credit: z.string().trim().min(1).max(200).nullable().optional(),
    status: contentStatus,
  })
  .superRefine((q, ctx) => {
    if (new Set(q.options).size !== 4) {
      ctx.addIssue({ code: "custom", path: ["options"], message: "options must be distinct" });
    }
    // No invented facts: an approved question must cite a source.
    if (q.status === "approved" && !q.source_url) {
      ctx.addIssue({ code: "custom", path: ["source_url"], message: "approved questions need a source_url" });
    }
    if (q.status === "approved") {
      const issue = imageIssue(q);
      if (issue) ctx.addIssue({ code: "custom", path: [issue === "needs_image" ? "image_path" : "image_credit"], message: issue });
    }
  });
export type Question = z.infer<typeof questionSchema>;

export const charadesWordSchema = z.object({
  lang,
  word: nonEmpty,
  category: nonEmpty,
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  status: contentStatus,
});
export type CharadesWord = z.infer<typeof charadesWordSchema>;

export const promptSchema = z.object({
  id: z.string().regex(/^prompt-\d{4}(-en)?$/),
  lang,
  text: nonEmpty,
  mood_min: mood,
  status: contentStatus,
});
export type Prompt = z.infer<typeof promptSchema>;

/**
 * "Do you know me?" questions: one about yourself, with 2–4 choices. There's no right
 * answer (the hot-seat player's own pick is the answer), so no source is needed, but
 * like everything else they're drafts until a human approves them.
 */
export const knowMeSchema = z.object({
  id: z.string().regex(/^knowme-\d{4}(-en)?$/),
  lang,
  text: nonEmpty,
  options: z.array(nonEmpty).min(2).max(4),
  mood_min: mood,
  status: contentStatus,
});
export type KnowMeQuestion = z.infer<typeof knowMeSchema>;

/**
 * "True or made up?" (صح ولا مألّفة؟) facts: a true, surprising sentence with a blank
 * ("____") and its real answer. Players write fake answers to fool each other; the decoys
 * are Kassa's own fakes, used when too few players wrote one. These are facts, so like
 * trivia questions an approved one needs a source_url.
 */
export const BLUFF_BLANK = "____";
export const bluffSchema = z
  .object({
    id: z.string().regex(/^bluff-\d{4}(-en)?$/),
    lang,
    text: nonEmpty.refine((t) => t.includes(BLUFF_BLANK), "needs a ____ blank"),
    answer: nonEmpty.max(40),
    decoys: z.array(nonEmpty.max(40)).min(2).max(3),
    mood_min: mood,
    source_url: z.url().nullable().optional(),
    status: contentStatus,
  })
  .superRefine((b, ctx) => {
    if (b.status === "approved" && !b.source_url) ctx.addIssue({ code: "custom", path: ["source_url"], message: "approved facts need a source_url" });
  });
export type BluffFact = z.infer<typeof bluffSchema>;

/**
 * "Name them all" (سمّيهم كلهم) lists: a title, a timer and the accepted items (each with
 * optional aliases). These are facts, so an approved list needs a source_url.
 */
export const nameAllListSchema = z
  .object({
    id: z.string().regex(/^list-\d{4}(-en)?$/),
    lang,
    title: nonEmpty.max(80),
    seconds: z.number().int().min(30).max(180),
    items: z.array(z.object({ name: nonEmpty.max(40), aliases: z.array(nonEmpty.max(40)).default([]) })).min(3).max(30),
    source_url: z.url().nullable().optional(),
    status: contentStatus,
  })
  .superRefine((l, ctx) => {
    if (l.status === "approved" && !l.source_url) ctx.addIssue({ code: "custom", path: ["source_url"], message: "approved lists need a source_url" });
  });
export type NameAllListContent = z.infer<typeof nameAllListSchema>;

/**
 * Map quiz (وين على الخريطة؟) maps: flat SVG regions built by scripts/make-maps.mjs from
 * public-domain data. A human checks the shapes and names before approving (source needed).
 */
export const mapSetSchema = z
  .object({
    id: z.string().regex(/^map-\d{4}$/),
    lang,
    title: nonEmpty.max(80),
    title_en: nonEmpty.max(80),
    width: z.number().int().min(100).max(2000),
    height: z.number().int().min(100).max(2000),
    regions: z
      .array(
        z.object({
          id: z.string().regex(/^[A-Z]{2}(-[A-Z0-9]{1,3})?$/),
          name: nonEmpty.max(40),
          name_en: nonEmpty.max(40),
          path: z.string().regex(/^M[-0-9. LMZ]+$/),
          cx: z.number(),
          cy: z.number(),
          small: z.boolean(),
          /** Small regions: where their round tap target sits (map units), with a line to the region. */
          tx: z.number().optional(),
          ty: z.number().optional(),
        }),
      )
      .min(4)
      .max(60)
      .refine((rs) => rs.every((r) => !r.small || (r.tx !== undefined && r.ty !== undefined)), "every small region needs a tap target (tx, ty)"),
    /** Radius of the round tap targets. */
    tap_r: z.number().min(20).max(80).default(40),
    source_url: z.url().nullable().optional(),
    status: contentStatus,
  })
  .superRefine((m, ctx) => {
    if (m.status === "approved" && !m.source_url) ctx.addIssue({ code: "custom", path: ["source_url"], message: "approved maps need a source_url" });
  });
export type MapSetContent = z.infer<typeof mapSetSchema>;

/**
 * Traits for "Who among us?" lines (template: "مين فينا… {trait}؟").
 * Traits that tease appearance, religion, weight, health or family status
 * are banned: the loader drops them, and a banned trait can never be approved.
 */
export const BANNED_TOPICS = ["appearance", "religion", "weight", "health", "family_status"] as const;
export const traitSchema = z
  .object({
    id: z.string().regex(/^trait-\d{4}(-en)?$/),
    lang,
    text: nonEmpty,
    mood_min: mood,
    banned: z.boolean().default(false),
    banned_topic: z.enum(BANNED_TOPICS).optional(),
    status: contentStatus,
  })
  .superRefine((t, ctx) => {
    if (t.banned && !t.banned_topic) {
      ctx.addIssue({ code: "custom", path: ["banned_topic"], message: "banned traits must name the topic" });
    }
    if (t.banned && t.status === "approved") {
      ctx.addIssue({ code: "custom", path: ["status"], message: "a banned trait can never be approved" });
    }
  });
export type Trait = z.infer<typeof traitSchema>;

export const traitTemplatesSchema = z.object({
  lang,
  templates: z.array(nonEmpty.refine((s) => s.includes("{trait}"), "template needs {trait}")).min(1),
});

/** Kassa events. Add new events here first; the tests check every event has lines. */
export const KASSA_EVENTS = [
  "lobby_welcome",
  "game_start",
  "correct",
  "wrong",
  "timeout",
  "streak_3",
  "perfect_round",
  "final_winner",
  "vote_reveal_winner",
  "vote_reveal_tie",
  "charades_got_it",
  "charades_time_up",
  "charades_steal",
] as const;
export const kassaEvent = z.enum(KASSA_EVENTS);
export type KassaEvent = z.infer<typeof kassaEvent>;

/** Placeholders a Kassa line may use. */
export const KASSA_PLACEHOLDERS = ["name", "points"] as const;

const kassaLine = nonEmpty.refine(
  (s) => [...s.matchAll(/\{(\w+)\}/g)].every((m) => (KASSA_PLACEHOLDERS as readonly string[]).includes(m[1])),
  "unknown placeholder (allowed: {name}, {points})",
);

export const kassaFileSchema = z.object({
  lang,
  status: contentStatus,
  events: z.record(kassaEvent, z.record(mood, z.array(kassaLine).min(5))),
});
export type KassaFile = z.infer<typeof kassaFileSchema>;

export const blocklistSchema = z.object({
  _note: z.string().optional(),
  ar: z.array(nonEmpty).min(1),
  en: z.array(nonEmpty).min(1),
});
export type Blocklist = z.infer<typeof blocklistSchema>;
