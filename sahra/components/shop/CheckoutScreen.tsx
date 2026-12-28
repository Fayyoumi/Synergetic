"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Kassa } from "@/components/Kassa";
import { Confetti } from "@/components/fx/Confetti";
import { Button, ButtonLink } from "@/components/ui";
import { formatNumber, formatPrice } from "@/lib/i18n/digits";
import type { OrderView } from "@/lib/shop/api";
import { shopAction } from "@/lib/shop/client";
import { ensureGuestSession } from "@/lib/supabase/session";
import { TokenAmount } from "./Coin";

/**
 * The test provider's checkout page: shows exactly what is being bought and lets you
 * "pay" or cancel. No money moves. A real provider replaces this with its own page.
 */
export function CheckoutScreen({ orderId }: { orderId: string }) {
  const t = useTranslations("shop");
  const locale = useLocale();
  const [order, setOrder] = useState<OrderView | null | "missing">(null);
  const [done, setDone] = useState<{ outcome: "paid" | "cancelled"; tokens: number } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void ensureGuestSession().then(async () => {
      const r = await fetch(`/api/shop/orders/${orderId}`, { cache: "no-store" })
        .then((x) => x.json())
        .catch(() => ({ ok: false }));
      if (alive) setOrder(r.ok ? r.order : "missing");
    });
    return () => {
      alive = false;
    };
  }, [orderId]);

  const finish = async (outcome: "paid" | "cancelled") => {
    setBusy(true);
    const r = await shopAction({ action: "test_pay", order: orderId, outcome });
    setBusy(false);
    if (r.ok) setDone({ outcome, tokens: r.shop.tokens });
  };

  if (order === "missing") {
    return (
      <div className="flex flex-col items-center gap-4 text-center">
        <Kassa mood="sad" size={110} />
        <p className="text-lg font-bold">{t("checkout.notFound")}</p>
        <ButtonLink href="/shop" tone="sunflower" size="md">
          {t("checkout.back")}
        </ButtonLink>
      </div>
    );
  }

  const settled = done?.outcome ?? (order && order.status !== "pending" ? order.status : null);

  return (
    <div className="flex flex-col gap-4" data-testid="checkout">
      {done?.outcome === "paid" && <Confetti count={50} />}
      <p className="rounded-[14px] ink-border bg-sunflower p-2 text-center font-bold" data-testid="test-banner">
        {t("testBanner")}
      </p>
      <section className="flex flex-col items-center gap-3 rounded-[22px] chunky-card bg-paper p-5 text-center" aria-busy={!order}>
        <Kassa mood={settled === "paid" ? "laughing" : settled === "cancelled" ? "sad" : "cheeky"} size={110} />
        <p>{t("checkout.body")}</p>
        {order && (
          <>
            <p className="display-text text-2xl">
              {t("checkout.summary", { name: t(`packs.${order.pack}`), tokens: formatNumber(order.tokens, locale) })}
            </p>
            <p className="text-lg font-bold" data-testid="checkout-total">
              {t("checkout.total", { price: formatPrice(order.priceFils, locale) })}
            </p>
          </>
        )}
      </section>
      <p role="status" aria-live="polite" className={settled ? "rounded-[16px] ink-border bg-chair p-3 text-center font-bold" : "sr-only"} data-testid="checkout-result" data-outcome={settled ?? ""}>
        {settled === "paid" && done ? (
          <span className="inline-flex items-center gap-2">
            {t("checkout.paid", { count: formatNumber(done.tokens, locale) })}
            <TokenAmount value="" />
          </span>
        ) : settled === "paid" ? (
          t("checkout.paid", { count: "…" })
        ) : settled === "cancelled" ? (
          t("checkout.cancelled")
        ) : (
          ""
        )}
      </p>
      {!settled ? (
        <div className="flex flex-col gap-2">
          <Button tone="sunflower" size="xl" block disabled={!order || busy} onClick={() => void finish("paid")} data-testid="test-pay">
            {t("checkout.pay")}
          </Button>
          <Button tone="paper" size="lg" block disabled={!order || busy} onClick={() => void finish("cancelled")} data-testid="test-cancel">
            {t("checkout.cancel")}
          </Button>
        </div>
      ) : (
        <ButtonLink href="/shop" tone="sunflower" size="lg" block data-testid="back-to-shop">
          {t("checkout.back")}
        </ButtonLink>
      )}
    </div>
  );
}
