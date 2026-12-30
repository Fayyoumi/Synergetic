import { getTranslations } from "next-intl/server";
import { ButtonLink } from "@/components/ui";
import { GameArt } from "@/components/play/GameArt";
import { formatNumber } from "@/lib/i18n/digits";
import { PrintButton } from "./PrintButton";

const STEPS = ["s1", "s2", "s3", "s4", "s5", "s6", "s7"] as const;
const GAMES = [
  { key: "teamTrivia", guide: "gTeamTrivia" },
  { key: "charades", guide: "gCharades" },
  { key: "whoAmongUs", guide: "gWhoAmongUs" },
  { key: "knowMe", guide: "gKnowMe" },
  { key: "bluff", guide: "gBluff" },
  { key: "whoWrote", guide: "gWhoWrote" },
  { key: "mafia", guide: "gMafia" },
] as const;

/** "How to run a Sahra night": the pilot hosts' one-page guide (server-rendered, printable). */
export async function HostGuide({ locale }: { locale: string }) {
  const t = await getTranslations("hostGuide");
  const tg = await getTranslations("play.games");
  return (
    <article className="flex flex-col gap-5 print:gap-2.5 print:text-[9.5pt] print:leading-snug" data-testid="host-guide">
      <p className="text-muted">{t("intro")}</p>
      <PrintButton label={t("print")} />

      <section aria-labelledby="g-before" className="flex flex-col gap-2">
        <h2 id="g-before" className="display-text text-2xl print:text-lg">
          {t("before")}
        </h2>
        <ul className="flex list-disc flex-col gap-1 ps-5 print:block print:columns-2 print:gap-x-8">
          {(["a", "b", "c"] as const).map((k) => (
            <li key={k} className="print:break-inside-avoid">{t(`beforeItems.${k}`)}</li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="g-steps" className="flex flex-col gap-3 print:gap-2">
        <h2 id="g-steps" className="display-text text-2xl print:text-lg">
          {t("steps")}
        </h2>
        <ol className="flex flex-col gap-3 print:block print:columns-2 print:gap-x-6 [&>li]:print:mb-2">
          {STEPS.map((s, i) => (
            <li key={s} className="flex gap-3 rounded-[20px] ink-border bg-paper p-3 print:break-inside-avoid print:rounded-none print:border-0 print:p-0">
              <span className="display-text flex size-10 shrink-0 items-center justify-center rounded-full bg-sunflower ink-border text-xl print:size-7 print:text-base" aria-hidden="true">
                {formatNumber(i + 1, locale)}
              </span>
              <div className="flex flex-col gap-1">
                <h3 className="font-bold">{t(`${s}t`)}</h3>
                <p>{t(`${s}b`)}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="g-games" className="flex flex-col gap-3 print:gap-1.5">
        <h2 id="g-games" className="display-text text-2xl print:text-lg">
          {t("games")}
        </h2>
        <p className="text-muted">{t("gamesBody")}</p>
        <ul className="flex flex-col gap-2 print:block print:columns-2 print:gap-x-6 [&>li]:print:mb-1">
          {GAMES.map((g) => (
            <li key={g.key} className="flex items-start gap-3 print:break-inside-avoid">
              <span className="shrink-0 print:hidden">
                <GameArt kind={g.key} size={44} />
              </span>
              <p>
                <strong>{tg(`${g.key}.name`)}</strong>: {t(g.guide)}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="g-safety" className="flex flex-col gap-2">
        <h2 id="g-safety" className="display-text text-2xl print:text-lg">
          {t("safety")}
        </h2>
        <ul className="flex list-disc flex-col gap-1 ps-5 print:block print:columns-2 print:gap-x-8">
          {(["a", "b", "c", "d"] as const).map((k) => (
            <li key={k} className="print:break-inside-avoid">{t(`safetyItems.${k}`)}</li>
          ))}
        </ul>
      </section>

      <ButtonLink href="/play/group" tone="sunflower" size="lg" className="print:hidden">
        {t("cta")}
      </ButtonLink>
    </article>
  );
}
