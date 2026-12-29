import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BackHeader } from "@/components/BackHeader";
import { BottomNav } from "@/components/BottomNav";
import { PhoneShell } from "@/components/PhoneShell";
import { GroupScreen } from "@/components/groups/GroupScreen";

export async function generateMetadata({ params }: PageProps<"/[locale]/groups/[id]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "groups" });
  return { title: t("title") };
}

export default async function GroupPage({ params }: PageProps<"/[locale]/groups/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("groups");
  return (
    <>
      <PhoneShell lights={false}>
        <BackHeader title={t("title")} href="/groups" />
        <GroupScreen id={id} />
      </PhoneShell>
      <BottomNav />
    </>
  );
}
