import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BackHeader } from "@/components/BackHeader";
import { PhoneShell } from "@/components/PhoneShell";
import { PromptFlow } from "@/components/who/PromptFlow";

export async function generateMetadata({ params }: PageProps<"/[locale]/groups/[id]/prompts">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "groups" });
  return { title: t("promptsTitle"), robots: { index: false } };
}

/** Secret prompts answered ahead of the group's next night. */
export default async function GroupPromptsPage({ params }: PageProps<"/[locale]/groups/[id]/prompts">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("groups");
  return (
    <PhoneShell lights={false}>
      <BackHeader title={t("promptsTitle")} href={`/groups/${id}`} />
      <PromptFlow endpoint={`/api/groups/${id}/prompts?locale=${locale}`} doneBody={t("promptsDone")} />
    </PhoneShell>
  );
}
