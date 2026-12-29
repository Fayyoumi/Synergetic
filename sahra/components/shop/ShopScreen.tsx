"use client";

import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Chip } from "@/components/Chip";
import { Kassa } from "@/components/Kassa";
import { WeddingLights } from "@/components/WeddingLights";
import { Sticker } from "@/components/emotes/Sticker";
import { Confetti } from "@/components/fx/Confetti";
import { Button, ButtonLink, SpeechBubble } from "@/components/ui";
import { EMOTES } from "@/lib/game/emotes";
import { ITEM_KINDS, REWARD_TOKENS, SHOP_ITEMS, STREAK_FREEZE, TOKEN_PACKS, type EquipSlot, type ShopItem } from "@/lib/game/shop";
import { Thermos } from "./Thermos";
import { formatNumber, formatPrice } from "@/lib/i18n/digits";
import { useProfile } from "@/lib/profile/client";
import { shopAction, useShop } from "@/lib/shop/client";
import { TokenAmount } from "./Coin";
import { FramedAvatar } from "./FramedAvatar";

type Note = { kind: "ok" | "warn"; text: string } | null;

function Preview({ item, color, letter }: { item: ShopItem; color: string; letter: string }) {
  if (item.kind === "stickers") {
    return (
      <span className="flex flex-wrap justify-center gap-1">
        {EMOTES.filter((e) => e.pack === item.id).map((e) => (
          <Sticker key={e.id} id={e.id} size={36} />
        ))}
      </span>
    );
  }
  if (item.kind === "frame") return <FramedAvatar color={color} letter={letter} frame={item.id} size={60} />;
  if (item.kind === "outfit") return <Kassa mood="cheeky" size={92} outfit={item.id} animated={false} />;
  // A little TV with the gold lights across the top.
  return (
    <span className="flex w-full flex-col items-center">
      <span className="flex h-16 w-full justify-center overflow-hidden rounded-[12px] border-[3px] border-ink bg-cream">
        <span className="w-[340px] shrink-0">
          <WeddingLights variant="wide" palette="gold" />
        </span>
      </span>
      <span className="h-2 w-3 bg-ink" />
      <span className="h-1.5 w-12 rounded-full bg-ink" />
    </span>
  );
}

/** The shop: token balance, token packs (real money, adults with an account) and cosmetic items (tokens). */
export function ShopScreen() {
  const t = useTranslations("shop");
  const tp = useTranslations("profile");
  const locale = useLocale();
  const shop = useShop();
  const profile = useProfile();
  const me = profile?.ok ? profile.profile : null;
  const color = me?.avatarColor ?? "#FFC93C";
  const letter = (me?.displayName || tp("guest")).trim().charAt(0);
  const [note, setNote] = useState<Note>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<ShopItem | typeof STREAK_FREEZE | null>(null);
  const [celebrate, setCelebrate] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);

  const n = (v: number) => formatNumber(v, locale);
  const owned = new Set(shop?.owned ?? []);
  const name = (id: string) => t(`items.${id}.name`);

  const ask = (item: ShopItem | typeof STREAK_FREEZE) => {
    setNote(null);
    if (shop && shop.tokens < item.price) {
      setNote({ kind: "warn", text: t("poor") });
      return;
    }
    setPending(item);
    dialog.current?.showModal();
  };

  const buy = async () => {
    if (!pending) return;
    const item = pending;
    dialog.current?.close();
    setBusy(true);
    const r = await shopAction(item.id === STREAK_FREEZE.id ? { action: "buy_freeze" } : { action: "buy", item: item.id });
    setBusy(false);
    if (r.ok) {
      setNote({ kind: "ok", text: item.id === STREAK_FREEZE.id ? t("freeze.bought") : t("bought", { name: name(item.id) }) });
      setCelebrate((c) => c + 1);
    } else setNote({ kind: "warn", text: r.error === "poor" ? t("poor") : r.error === "full" ? t("freeze.full") : t("errors.generic") });
  };

  const equip = async (slot: EquipSlot, item: string | null) => {
    setBusy(true);
    const r = await shopAction({ action: "equip", slot, item });
    setBusy(false);
    if (!r.ok) setNote({ kind: "warn", text: t("errors.generic") });
  };

  const order = async (pack: string) => {
    setNote(null);
    setBusy(true);
    const r = await shopAction({ action: "order", pack, locale: locale === "en" ? "en" : "ar" });
    if (r.ok && r.checkoutUrl) {
      window.location.assign(r.checkoutUrl);
      return;
    }
    setBusy(false);
    setNote({ kind: "warn", text: !r.ok && r.error in { needs_account: 1, needs_birth_year: 1, minor: 1, payments_off: 1 } ? t(`money.${r.error}`) : t("errors.generic") });
  };

  const moneyBlock = !shop ? null : !shop.paymentsEnabled ? "payments_off" : shop.money !== "ok" ? shop.money : null;

  return (
    <div className="flex flex-col gap-5" data-testid="shop">
      {celebrate > 0 && <Confetti key={celebrate} count={40} />}
      {(shop?.earnedNow ?? 0) > 0 && celebrate === 0 && <Confetti count={30} />}

      {(shop?.earnedNow ?? 0) > 0 && (
        <p className="anim-pop fixed inset-x-4 top-4 z-40 mx-auto max-w-[440px] rounded-[18px] border-2 border-b-[6px] border-ink bg-sunflower p-3 text-center text-lg font-bold" data-testid="earned-now">
          {t("earnedNow", { count: n(shop!.earnedNow) })}
        </p>
      )}

      <section className="flex items-center gap-3 rounded-[22px] chunky-card bg-ink p-4 text-cream" aria-busy={!shop}>
        <div className="flex flex-1 flex-col">
          <span className="text-sm text-sunflower">{t("balance")}</span>
          <span className="display-text text-4xl" data-testid="shop-balance" data-value={shop?.tokens ?? ""} aria-label={shop ? t("balanceLabel", { count: n(shop.tokens) }) : undefined}>
            <TokenAmount value={shop ? n(shop.tokens) : "…"} size={30} />
          </span>
          {/* Reserved line, so the test-mode note doesn't push the page down when it appears. */}
          <span className="min-h-5 text-xs font-bold text-sunflower" data-testid={shop?.testPayments ? "test-banner" : undefined}>
            {shop?.testPayments ? t("testBanner") : ""}
          </span>
        </div>
      </section>

      {/* Rendered with the page (not after the data), so the screen fills in at once. */}
      <div className="flex items-end gap-3">
        <Kassa mood="laughing" size={96} className="shrink-0" outfit={shop?.equipped.outfit} />
        <SpeechBubble>
          <span className="text-lg">{t("intro")}</span>
        </SpeechBubble>
      </div>

      <p role="status" aria-live="polite" className={note ? `rounded-[16px] ink-border p-3 font-bold ${note.kind === "ok" ? "bg-chair" : "bg-paper"}` : "sr-only"} data-testid="shop-status">
        {note?.text ?? ""}
      </p>

      {/* Token packs (real money) */}
      <section aria-labelledby="packs-title" className="flex flex-col gap-3">
        <h2 id="packs-title" className="display-text text-2xl">
          {t("sections.packs")}
        </h2>
        {!shop && (
          // Holds the place of the note most visitors (guests) see, so nothing jumps when it loads.
          <div className="invisible flex flex-col gap-2 rounded-[18px] border-2 p-3" aria-hidden="true">
            <p className="text-sm">{t("money.needs_account")}</p>
            <span className="min-h-12" />
          </div>
        )}
        {moneyBlock && (
          <div className="flex flex-col gap-2 rounded-[18px] ink-border bg-paper p-3" data-testid="money-note" data-reason={moneyBlock}>
            <p className="text-sm">{t(`money.${moneyBlock}`)}</p>
            {moneyBlock === "needs_account" && (
              <ButtonLink href="/login" tone="sunflower" size="md" className="self-start">
                {t("saveAccount")}
              </ButtonLink>
            )}
            {moneyBlock === "needs_birth_year" && (
              <ButtonLink href="/profile" tone="sunflower" size="md" className="self-start">
                {t("goProfile")}
              </ButtonLink>
            )}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          {TOKEN_PACKS.map((p) => (
            <div key={p.id} className="flex flex-col items-center gap-2 rounded-[20px] chunky-card bg-paper p-3 text-center" data-testid={`pack-${p.id}`}>
              <span className="display-text text-xl">{t(`packs.${p.id}`)}</span>
              <TokenAmount value={n(p.tokens)} size={24} className="text-2xl" />
              <span className="min-h-6">{p.bonusPct > 0 && <Chip tone="chair">{t("bonus", { pct: n(p.bonusPct) })}</Chip>}</span>
              <Button
                tone="sunflower"
                size="md"
                block
                disabled={busy || !!moneyBlock || !shop}
                onClick={() => void order(p.id)}
                data-testid={`order-${p.id}`}
              >
                <span dir={locale === "ar" ? "rtl" : "ltr"}>{formatPrice(p.priceFils, locale)}</span>
              </Button>
            </div>
          ))}
        </div>
        <p className="text-sm text-muted">{t("priceNote")}</p>
      </section>

      {/* The streak freeze (tokens, use-up) */}
      <section aria-labelledby="freeze-title" className="flex items-center gap-4 rounded-[20px] chunky-card bg-paper p-4" data-testid="item-streak_freeze">
        <Thermos size={72} />
        <div className="flex flex-1 flex-col gap-1">
          <h2 id="freeze-title" className="display-text text-2xl">
            {name(STREAK_FREEZE.id)}
          </h2>
          <p className="text-sm">{t(`items.${STREAK_FREEZE.id}.desc`)}</p>
          <p className="text-sm font-bold" data-testid="freeze-held">
            {t("freeze.held", { count: shop ? n(shop.freezes) : "…", max: n(shop?.maxFreezes ?? 2) })}
          </p>
        </div>
        <div className="w-28">
          {shop && shop.freezes >= shop.maxFreezes ? (
            <Chip tone="chair" className="justify-center">
              {t("freeze.fullShort")}
            </Chip>
          ) : (
            <Button tone="paper" size="md" block disabled={busy || !shop} onClick={() => ask(STREAK_FREEZE)} data-testid="buy-streak_freeze" aria-label={`${t("buy")}: ${name(STREAK_FREEZE.id)}, ${t("price", { price: n(STREAK_FREEZE.price) })}`}>
              <TokenAmount value={n(STREAK_FREEZE.price)} />
            </Button>
          )}
        </div>
      </section>

      {/* Items (tokens) */}
      {ITEM_KINDS.map((kind) => (
        <section key={kind} aria-labelledby={`kind-${kind}`} className="flex flex-col gap-3">
          <h2 id={`kind-${kind}`} className="display-text text-2xl">
            {t(`sections.${kind}`)}
          </h2>
          <div className="grid grid-cols-2 gap-3">
            {SHOP_ITEMS.filter((i) => i.kind === kind).map((item) => {
              const has = owned.has(item.id);
              const slot = item.kind === "stickers" ? null : (item.kind as EquipSlot);
              const inUse = slot ? shop?.equipped[slot] === item.id : has;
              return (
                <article
                  key={item.id}
                  className={`flex flex-col items-center gap-2 rounded-[20px] p-3 text-center ${inUse && slot ? "bg-sunflower ink-border-thick" : "chunky-card bg-paper"}`}
                  data-testid={`item-${item.id}`}
                  data-owned={has}
                >
                  <div className="flex min-h-24 w-full items-center justify-center">
                    <Preview item={item} color={color} letter={letter} />
                  </div>
                  {inUse && slot && <Chip tone="ink">{t("using")}</Chip>}
                  <h3 className="font-bold leading-tight">{name(item.id)}</h3>
                  <p className="text-xs text-muted">{t(`items.${item.id}.desc`)}</p>
                  <div className="mt-auto w-full">
                    {!has ? (
                      <Button tone="paper" size="md" block disabled={busy || !shop} onClick={() => ask(item)} data-testid={`buy-${item.id}`} aria-label={`${t("buy")}: ${name(item.id)}, ${t("price", { price: n(item.price) })}`}>
                        <TokenAmount value={n(item.price)} />
                      </Button>
                    ) : !slot ? (
                      <Chip tone="chair" className="justify-center">
                        {t("owned")}
                      </Chip>
                    ) : inUse ? (
                      <Button tone="ink" size="md" block disabled={busy} onClick={() => void equip(slot, null)} data-testid={`takeoff-${item.id}`} aria-pressed="true">
                        {t("takeOff")}
                      </Button>
                    ) : (
                      <Button tone="chair" size="md" block disabled={busy} onClick={() => void equip(slot, item.id)} data-testid={`use-${item.id}`} aria-pressed="false">
                        {t("use")}
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}

      <section aria-labelledby="earn-title" className="flex flex-col gap-2 rounded-[20px] ink-border bg-paper p-4">
        <h2 id="earn-title" className="display-text text-2xl">
          {t("earnTitle")}
        </h2>
        <ul className="flex flex-col gap-1">
          {[
            [t("earnLevel"), REWARD_TOKENS.level],
            [t("earnDaily"), REWARD_TOKENS.daily],
            [t("earnStreak"), REWARD_TOKENS.streak],
          ].map(([label, amount]) => (
            <li key={label as string} className="flex items-center justify-between gap-2">
              <span>{label}</span>
              <TokenAmount value={t("earnAmount", { count: n(amount as number) })} />
            </li>
          ))}
        </ul>
      </section>

      <dialog
        ref={dialog}
        className="m-auto w-[min(92vw,420px)] rounded-[24px] border-2 border-b-[6px] border-ink bg-paper p-5 text-ink backdrop:bg-ink/60"
        aria-labelledby="confirm-title"
        onClose={() => setPending(null)}
        data-testid="confirm-dialog"
      >
        {pending && (
          <div className="flex flex-col items-center gap-3 text-center">
            {"kind" in pending ? <Preview item={pending} color={color} letter={letter} /> : <Thermos size={80} />}
            <h2 id="confirm-title" className="display-text text-2xl">
              {t("confirmTitle", { name: name(pending.id) })}
            </h2>
            <p>{"kind" in pending ? t("confirmBody", { price: n(pending.price) }) : t("freeze.confirmBody", { price: n(pending.price) })}</p>
            <div className="flex w-full gap-2">
              <Button tone="sunflower" size="lg" block onClick={() => void buy()} data-testid="confirm-buy" autoFocus>
                {t("confirm")}
              </Button>
              <Button tone="paper" size="lg" block onClick={() => dialog.current?.close()}>
                {t("cancel")}
              </Button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
