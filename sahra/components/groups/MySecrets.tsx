"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui";
import type { NightView } from "@/lib/rooms/night";

/** Night page, on a group's night: keep your own secret answers in the group's memories (your choice only). */
export function MySecrets({ code, night }: { code: string; night: NightView }) {
  const t = useTranslations("groups");
  const [secrets, setSecrets] = useState(night.mySecrets);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState(false);
  if (!night.group || !secrets.length) return null;

  const toggle = async (id: string, saved: boolean) => {
    setBusy(id);
    setError(false);
    const r = await fetch(`/api/rooms/${code}/night`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ answerId: id, saved }),
    })
      .then((x) => x.json())
      .catch(() => null);
    setBusy(null);
    if (r?.ok) setSecrets((all) => all.map((s) => (s.id === id ? { ...s, saved } : s)));
    else setError(true);
  };

  return (
    <section className="flex flex-col gap-3" aria-labelledby="my-secrets" data-testid="my-secrets">
      <h2 id="my-secrets" className="display-text text-3xl">
        {t("secretsTitle")}
      </h2>
      <p className="text-muted">{t("secretsBody", { name: night.group.name })}</p>
      <ul className="flex flex-col gap-3">
        {secrets.map((s) => (
          <li key={s.id} className={`flex flex-col gap-2 rounded-[20px] px-4 py-3 ${s.saved ? "bg-sunflower ink-border-thick" : "bg-paper ink-border"}`}>
            <span className="text-sm font-semibold" dir="auto">
              {s.prompt}
            </span>
            <span className="display-text text-xl" dir="auto">
              {s.answer}
            </span>
            {s.saved && <span className="text-sm font-bold">{t("secretKept")}</span>}
            <Button
              tone={s.saved ? "paper" : "chair"}
              size="md"
              className="self-start"
              disabled={busy === s.id}
              onClick={() => void toggle(s.id, !s.saved)}
              data-testid={s.saved ? "secret-unkeep" : "secret-keep"}
            >
              {s.saved ? t("secretUnkeep") : t("secretKeep")}
            </Button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="font-semibold text-tomato">
          {t("errors.generic")}
        </p>
      )}
    </section>
  );
}
