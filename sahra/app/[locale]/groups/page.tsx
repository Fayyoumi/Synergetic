import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BackHeader } from "@/components/BackHeader";
import { BottomNav } from "@/components/BottomNav";
import { PhoneShell } from "@/components/PhoneShell";
import { GroupsScreen } from "@/components/groups/GroupsScreen";

export async function generateMetadata({ params }: PageProps<"/[locale]/groups">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "groups" });
  return { title: t("title") };
}

export default async function GroupsPage({ params }: PageProps<"/[locale]/groups">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("groups");
  return (
    <>
      <PhoneShell lights={false}>
        <BackHeader title={t("title")} href="/" />
        <GroupsScreen />
      </PhoneShell>
      <BottomNav />
    </>
  );
}
