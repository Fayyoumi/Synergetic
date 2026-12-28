import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BackHeader } from "@/components/BackHeader";
import { BottomNav } from "@/components/BottomNav";
import { PhoneShell } from "@/components/PhoneShell";
import { StreakCard } from "@/components/play/StreakCard";
import { Link } from "@/i18n/navigation";
import { GameArt } from "@/components/play/GameArt";
import { Kassa } from "@/components/Kassa";

export async function generateMetadata({ params }: PageProps<"/[locale]/play">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "nav" });
  return { title: t("play") };
}


/** Play hub, step 1: choose Solo or Group. */
export default async function PlayPage({ params }: PageProps<"/[locale]/play">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("play");

  return (
    <>
      <PhoneShell lights={false}>
        <BackHeader title={t("title")} href="/" />
        <p className="text-lg text-muted">{t("subtitle")}</p>
        <Link href="/play/solo" className="chunky relative flex flex-col gap-2 overflow-hidden rounded-[26px] bg-chair p-6 text-ink">
          <span className="flex h-20 w-20 items-center justify-center rounded-[20px] border-2 border-ink bg-cream">
            <GameArt kind="solo" size={60} />
          </span>
          <span className="display-text text-5xl">{t("solo")}</span>
          <span className="text-lg">{t("soloBody")}</span>
        </Link>
        <Link href="/play/group" className="chunky relative flex flex-col gap-2 overflow-hidden rounded-[26px] bg-tomato p-6 text-cream">
          <span className="flex items-end justify-between">
            <span className="flex h-20 w-20 items-center justify-center rounded-[20px] border-2 border-ink bg-cream">
              <GameArt kind="group" size={60} />
            </span>
            <Kassa mood="laughing" size={84} animated />
          </span>
          <span className="display-text text-5xl">{t("group")}</span>
          <span className="text-lg">{t("groupBody")}</span>
        </Link>
        <div className="mt-auto">
          <StreakCard />
        </div>
      </PhoneShell>
      <BottomNav />
    </>
  );
}
