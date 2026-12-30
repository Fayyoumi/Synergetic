import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PhoneShell } from "@/components/PhoneShell";
import { SoloTrivia } from "@/components/solo/SoloTrivia";
import { category } from "@/lib/content/schemas";

export async function generateMetadata({ params }: PageProps<"/[locale]/play/trivia">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "play" });
  return { title: t("games.trivia.name") };
}

export default async function TriviaPage({ params, searchParams }: PageProps<"/[locale]/play/trivia">) {
  const { locale } = await params;
  // "Practise it" from the profile stats: ?cat=sci starts with only that category picked.
  const cat = category.safeParse((await searchParams).cat);
  setRequestLocale(locale);
  return (
    <PhoneShell lights={false}>
      <SoloTrivia mode="classic" preset={cat.success ? cat.data : undefined} />
    </PhoneShell>
  );
}
