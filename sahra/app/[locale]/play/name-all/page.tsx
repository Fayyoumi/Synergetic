import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BackHeader } from "@/components/BackHeader";
import { PhoneShell } from "@/components/PhoneShell";
import { NameAllGame } from "@/components/nameAll/NameAllGame";

export async function generateMetadata({ params }: PageProps<"/[locale]/play/name-all">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "play" });
  return { title: t("games.nameAll.name") };
}

export default async function NameAllPage({ params }: PageProps<"/[locale]/play/name-all">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("play");
  return (
    <PhoneShell lights={false}>
      <BackHeader title={t("games.nameAll.name")} href="/play/solo" />
      <NameAllGame />
    </PhoneShell>
  );
}
