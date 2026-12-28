import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BackHeader } from "@/components/BackHeader";
import { PhoneShell } from "@/components/PhoneShell";
import { CheckoutScreen } from "@/components/shop/CheckoutScreen";

export async function generateMetadata({ params }: PageProps<"/[locale]/shop/checkout/[id]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "shop" });
  return { title: t("checkout.title"), robots: { index: false } };
}

export default async function CheckoutPage({ params }: PageProps<"/[locale]/shop/checkout/[id]">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("shop");
  return (
    <PhoneShell lights={false}>
      <BackHeader title={t("checkout.title")} href="/shop" />
      <CheckoutScreen orderId={id} />
    </PhoneShell>
  );
}
