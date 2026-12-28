import { getTranslations, setRequestLocale } from "next-intl/server";
import { MyKassa } from "@/components/shop/MyKassa";
import { LanguageToggle } from "@/components/LanguageToggle";
import { PhoneShell } from "@/components/PhoneShell";
import { ButtonLink, Card, SpeechBubble } from "@/components/ui";
import { BottomNav } from "@/components/BottomNav";
import { JoinCodeForm } from "@/components/room/JoinCodeForm";
import { PlayerCard } from "@/components/level/PlayerCard";
import { DailyCard } from "@/components/play/DailyCard";
import { GameArt } from "@/components/play/GameArt";

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("home");
  const c = await getTranslations("common");

  return (
    <>
    <PhoneShell>
      <header className="flex items-center justify-between pt-1">
        <h1 className="display-text text-5xl text-tomato">{c("appName")}</h1>
        <LanguageToggle />
      </header>

      <PlayerCard />

      <section className="flex items-end gap-3 anim-rise">
        <MyKassa mood="cheeky" size={110} label={c("kassa")} className="shrink-0" animated />
        <SpeechBubble>{t("greetingGuest")}</SpeechBubble>
      </section>

      <ButtonLink href="/play" tone="tomato" size="xl" block className="min-h-20 justify-between text-4xl" data-testid="play-now">
        <span>{t("playNow")}</span>
        <span className="flex h-14 w-14 items-center justify-center rounded-[14px] border-2 border-ink bg-cream">
          <GameArt kind="group" size={44} />
        </span>
      </ButtonLink>

      <DailyCard />

      <Card chunky>
        <JoinCodeForm compact />
      </Card>

      <section aria-labelledby="groups-title" className="flex flex-col gap-3">
        <h2 id="groups-title" className="display-text text-2xl">
          {t("groupsTitle")}
        </h2>
        <Card>
          <p className="text-muted">{t("groupsEmpty")}</p>
        </Card>
      </section>
    </PhoneShell>
    <BottomNav />
    </>
  );
}
