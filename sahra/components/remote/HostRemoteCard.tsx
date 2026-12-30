"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui";

/**
 * TV lobby: pair the host's phone as a remote. Shows a one-time QR code; once a phone
 * pairs, the code is used up and the card says the remote is connected.
 */
export function HostRemoteCard({
  code,
  paired,
  onOpen,
  onStop,
}: {
  code: string;
  paired: boolean;
  onOpen: () => Promise<string | null>;
  onStop: () => void;
}) {
  const t = useTranslations("remote");
  const [token, setToken] = useState<string | null>(null);
  const [qr, setQr] = useState("");
  const [wasPaired, setWasPaired] = useState(paired);

  // A phone just paired: the shown code is used up.
  if (paired !== wasPaired) {
    setWasPaired(paired);
    if (paired) {
      setToken(null);
      setQr("");
    }
  }

  useEffect(() => {
    if (!token) return;
    let alive = true;
    void QRCode.toString(`${window.location.origin}/remote/${code}?t=${token}`, {
      type: "svg",
      margin: 1,
      color: { dark: "#2B1B17", light: "#FFFFFF" },
    }).then((svg) => alive && setQr(svg));
    return () => {
      alive = false;
    };
  }, [token, code]);

  return (
    <div className="flex flex-col gap-3 rounded-[20px] ink-border bg-paper p-4" data-testid="host-remote">
      <h3 className="display-text text-2xl">{t("title")}</h3>
      {paired && (
        <p className="text-lg font-semibold" role="status" data-testid="remote-paired">
          {t("paired")}
        </p>
      )}
      {token ? (
        <div className="flex items-center gap-4">
          <div
            className="size-40 shrink-0 rounded-[16px] ink-border bg-paper p-2 [&_svg]:h-full [&_svg]:w-full"
            role="img"
            aria-label={t("qrLabel")}
            data-testid="remote-qr"
            data-token={token}
            dangerouslySetInnerHTML={{ __html: qr }}
          />
          <p className="text-lg">{t("scan")}</p>
        </div>
      ) : (
        <p className="text-lg text-muted">{t("body")}</p>
      )}
      <div className="flex flex-wrap gap-2">
        {!token && (
          <Button tone="sunflower" size="md" onClick={() => void onOpen().then(setToken)} data-testid="remote-open">
            {paired ? t("pairAnother") : t("open")}
          </Button>
        )}
        {paired && (
          <Button tone="paper" size="md" onClick={onStop} data-testid="remote-stop">
            {t("stop")}
          </Button>
        )}
      </div>
    </div>
  );
}
