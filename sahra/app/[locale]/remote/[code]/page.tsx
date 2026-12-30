import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BackHeader } from "@/components/BackHeader";
import { PhoneShell } from "@/components/PhoneShell";
import { RemoteScreen } from "@/components/remote/RemoteScreen";

export async function generateMetadata({ params }: PageProps<"/[locale]/remote/[code]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "remote" });
  return { title: t("title"), robots: { index: false } };
}

/** The host's phone remote for a room (opened from the TV's pairing QR). */
export default async function RemotePage({ params }: PageProps<"/[locale]/remote/[code]">) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("remote");
  return (
    <PhoneShell lights={false}>
      <BackHeader title={t("title")} href="/" />
      <RemoteScreen code={code} />
    </PhoneShell>
  );
}
