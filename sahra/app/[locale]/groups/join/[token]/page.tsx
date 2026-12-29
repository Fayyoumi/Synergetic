import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BackHeader } from "@/components/BackHeader";
import { PhoneShell } from "@/components/PhoneShell";
import { GroupInviteScreen } from "@/components/groups/GroupInviteScreen";

export async function generateMetadata({ params }: PageProps<"/[locale]/groups/join/[token]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "groups" });
  return { title: t("inviteTitle") };
}

export default async function GroupInvitePage({ params }: PageProps<"/[locale]/groups/join/[token]">) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("groups");
  return (
    <PhoneShell lights={false}>
      <BackHeader title={t("inviteTitle")} href="/" />
      <GroupInviteScreen token={token} />
    </PhoneShell>
  );
}
