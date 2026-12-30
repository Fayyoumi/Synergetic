import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BackHeader } from "@/components/BackHeader";
import { BottomNav } from "@/components/BottomNav";
import { PhoneShell } from "@/components/PhoneShell";
import { HostGuide } from "@/components/guide/HostGuide";

export async function generateMetadata({ params }: PageProps<"/[locale]/host-guide">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "hostGuide" });
  return { title: t("title") };
}

/** The pilot hosts' guide: how to run a Sahra night. */
export default async function HostGuidePage({ params }: PageProps<"/[locale]/host-guide">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("hostGuide");
  return (
    <>
      <PhoneShell lights={false}>
        <div className="print:hidden">
          <BackHeader title={t("title")} href="/play/group" />
        </div>
        <h1 className="display-text hidden text-3xl print:block">{t("title")}</h1>
        <HostGuide locale={locale} />
      </PhoneShell>
      <BottomNav />
    </>
  );
}
