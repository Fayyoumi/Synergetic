/**
 * A player's trivia stats (pure), from their answered questions (solo and team trivia):
 * totals, accuracy, average seconds left, and the strongest and weakest category.
 * A category needs MIN_FOR_RANK answers before it can be called strongest or weakest.
 */
export const MIN_FOR_RANK = 5;

export type StatAnswer = { correct: boolean; timeLeft: number; category: string };
export type CategoryStat = { category: string; answered: number; correct: number; rate: number };
export type TriviaStats = {
  answered: number;
  correct: number;
  /** Whole percent, or null with no answers. */
  rate: number | null;
  /** Average whole seconds left on right answers, or null. */
  avgTimeLeft: number | null;
  categories: CategoryStat[];
  strongest: string | null;
  weakest: string | null;
};

const pct = (c: number, n: number) => Math.round((c / n) * 100);

export function triviaStats(answers: StatAnswer[]): TriviaStats {
  const by = new Map<string, { answered: number; correct: number }>();
  let correct = 0;
  let timeSum = 0;
  for (const a of answers) {
    const c = by.get(a.category) ?? { answered: 0, correct: 0 };
    c.answered += 1;
    if (a.correct) {
      c.correct += 1;
      correct += 1;
      timeSum += Math.max(0, Math.min(15, a.timeLeft));
    }
    by.set(a.category, c);
  }
  const categories = [...by.entries()]
    .map(([category, c]) => ({ category, answered: c.answered, correct: c.correct, rate: pct(c.correct, c.answered) }))
    .sort((a, b) => b.answered - a.answered || a.category.localeCompare(b.category));
  const ranked = categories.filter((c) => c.answered >= MIN_FOR_RANK);
  const best = [...ranked].sort((a, b) => b.rate - a.rate || b.answered - a.answered)[0] ?? null;
  const worst = [...ranked].sort((a, b) => a.rate - b.rate || b.answered - a.answered)[0] ?? null;
  return {
    answered: answers.length,
    correct,
    rate: answers.length ? pct(correct, answers.length) : null,
    avgTimeLeft: correct ? Math.round(timeSum / correct) : null,
    categories,
    strongest: best?.category ?? null,
    // With a single ranked category, or all equal, there's no "weakest".
    weakest: worst && best && worst.category !== best.category && worst.rate < best.rate ? worst.category : null,
  };
}
