import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BackHeader } from "@/components/BackHeader";
import { BottomNav } from "@/components/BottomNav";
import { PhoneShell } from "@/components/PhoneShell";
import { CupScreen } from "@/components/cup/CupScreen";

export async function generateMetadata({ params }: PageProps<"/[locale]/cup">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "cup" });
  return { title: t("title") };
}

export default async function CupPage({ params }: PageProps<"/[locale]/cup">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("cup");
  return (
    <>
      <PhoneShell lights={false}>
        <BackHeader title={t("title")} href="/" />
        <CupScreen />
      </PhoneShell>
      <BottomNav />
    </>
  );
}
