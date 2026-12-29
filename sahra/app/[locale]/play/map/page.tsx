import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BackHeader } from "@/components/BackHeader";
import { PhoneShell } from "@/components/PhoneShell";
import { MapQuizGame } from "@/components/mapQuiz/MapQuizGame";

export async function generateMetadata({ params }: PageProps<"/[locale]/play/map">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "play" });
  return { title: t("games.mapQuiz.name") };
}

export default async function MapPage({ params }: PageProps<"/[locale]/play/map">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("play");
  return (
    <PhoneShell lights={false}>
      <BackHeader title={t("games.mapQuiz.name")} href="/play/solo" />
      <MapQuizGame />
    </PhoneShell>
  );
}
