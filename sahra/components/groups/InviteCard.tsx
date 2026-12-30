"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { useLocale, useTranslations } from "next-intl";
import { Kassa } from "@/components/Kassa";
import { WeddingLights } from "@/components/WeddingLights";
import { Button, ButtonLink } from "@/components/ui";
import type { GroupDetail } from "@/lib/groups/api";
import { formatGathering, groupsApi } from "@/lib/groups/client";

/**
 * /groups/[id]/card: a printable invite card (one A4 sheet) for the group: its name,
 * the next gathering and a QR code to the invite link. Members only (the link is the invite).
 */
export function InviteCard({ id }: { id: string }) {
  const t = useTranslations("groups");
  const locale = useLocale();
  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [qr, setQr] = useState("");
  const [url, setUrl] = useState("");

  useEffect(() => {
    let alive = true;
    void groupsApi.get(id).then(async (r) => {
      if (!alive) return;
      if (!r.ok) {
        setMissing(true);
        return;
      }
      const link = `${window.location.origin}${locale === "en" ? "/en" : ""}/groups/join/${r.group.inviteToken}`;
      const svg = await QRCode.toString(link, { type: "svg", margin: 1, color: { dark: "#2B1B17", light: "#FFFFFF" } });
      if (!alive) return;
      setGroup(r.group);
      setUrl(link);
      setQr(svg);
    });
    return () => {
      alive = false;
    };
  }, [id, locale]);

  if (missing) {
    return (
      <div className="flex flex-col items-center gap-4 text-center" data-testid="group-missing">
        <Kassa mood="sad" size={120} />
        <p className="text-lg font-semibold">{t("errors.not_found")}</p>
        <ButtonLink href="/groups" tone="sunflower" size="lg">
          {t("title")}
        </ButtonLink>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4" aria-busy={!group}>
      <p className="text-muted print:hidden">{t("cardHint")}</p>
      <Button tone="sunflower" size="md" className="self-start print:hidden" disabled={!group} onClick={() => window.print()} data-testid="card-print">
        {t("cardPrint")}
      </Button>
      <article
        className="mx-auto flex w-full max-w-md flex-col items-center gap-4 overflow-hidden rounded-[28px] ink-border-thick bg-paper pb-6 text-center [print-color-adjust:exact] print:mt-[15mm] print:max-w-[130mm] print:break-inside-avoid"
        data-testid="invite-card"
      >
        <WeddingLights variant="phone" />
        <Kassa mood="cheeky" size={110} animated={false} />
        <p className="display-text px-4 text-2xl text-tomato">{t("cardInvited")}</p>
        <h2 className="display-text px-4 text-4xl leading-tight" data-testid="card-name">
          <span dir="auto">{group?.name ?? "…"}</span>
        </h2>
        <div className="flex flex-col items-center gap-1 px-4" data-testid="card-when">
          {group?.nextGatheringAt ? (
            <>
              <span className="text-lg font-semibold">{t("cardWhen")}</span>
              <span className="display-text text-2xl text-balance">{formatGathering(group.nextGatheringAt, locale)}</span>
            </>
          ) : (
            <span className="text-lg font-semibold">{group ? t("cardNoDate") : "…"}</span>
          )}
        </div>
        <div
          className="aspect-square w-56 rounded-[20px] ink-border bg-paper p-2 [&_svg]:h-full [&_svg]:w-full"
          role="img"
          aria-label={t("cardQr")}
          data-testid="card-qr"
          dangerouslySetInnerHTML={{ __html: qr }}
        />
        <p className="px-6 font-semibold">{t("cardScan")}</p>
        <p dir="ltr" className="break-all px-6 text-xs text-muted" data-testid="card-url">
          {url || "…"}
        </p>
        <p className="px-6 text-sm text-muted">{t("cardFooter")}</p>
      </article>
    </div>
  );
}
