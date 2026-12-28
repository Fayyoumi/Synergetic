import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BackHeader } from "@/components/BackHeader";
import { BottomNav } from "@/components/BottomNav";
import { PhoneShell } from "@/components/PhoneShell";
import { LeagueScreen } from "@/components/leagues/LeagueScreen";

export async function generateMetadata({ params }: PageProps<"/[locale]/leagues">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "leagues" });
  return { title: t("title") };
}

export default async function LeaguesPage({ params }: PageProps<"/[locale]/leagues">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("leagues");
  return (
    <>
      <PhoneShell lights={false}>
        <BackHeader title={t("title")} href="/" />
        <LeagueScreen />
      </PhoneShell>
      <BottomNav />
    </>
  );
}
