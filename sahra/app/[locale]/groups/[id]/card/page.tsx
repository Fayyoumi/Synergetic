import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BackHeader } from "@/components/BackHeader";
import { PhoneShell } from "@/components/PhoneShell";
import { InviteCard } from "@/components/groups/InviteCard";

export async function generateMetadata({ params }: PageProps<"/[locale]/groups/[id]/card">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "groups" });
  return { title: t("cardTitle"), robots: { index: false } };
}

/** A printable invite card for a group (members only). */
export default async function GroupCardPage({ params }: PageProps<"/[locale]/groups/[id]/card">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("groups");
  return (
    <PhoneShell lights={false}>
      <div className="print:hidden">
        <BackHeader title={t("cardTitle")} href={`/groups/${id}`} />
      </div>
      <InviteCard id={id} />
    </PhoneShell>
  );
}
