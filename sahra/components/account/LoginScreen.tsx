"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Kassa } from "@/components/Kassa";
import { LevelBadge, XpBar } from "@/components/level/LevelBadge";
import { Button, ButtonLink, Card, SpeechBubble } from "@/components/ui";
import {
  accountState,
  continueWithGoogle,
  googleSignInEnabled,
  saveProgressWithEmail,
  sendSignInLink,
  signOut,
  type AccountState,
} from "@/lib/account/client";
import { useProfile } from "@/lib/profile/client";

type Mode = "save" | "signin";

/**
 * Accounts: a guest saves their progress (same account, gains an email), or someone signs in
 * to an account they already have. Renders the form at once; only the mode waits for the session.
 */
export function LoginScreen() {
  const t = useTranslations("account");
  const tc = useTranslations("common");
  const locale = useLocale();
  const profile = useProfile();
  const [state, setState] = useState<AccountState | null>(null);
  const [mode, setMode] = useState<Mode>("save");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exists, setExists] = useState(false);

  useEffect(() => {
    void accountState().then((s) => {
      setState(s);
      if (s.kind === "none") setMode("signin");
      if (s.kind === "guest" && s.pendingEmail) setSentTo(s.pendingEmail);
    });
  }, []);

  const xp = profile?.ok ? profile.profile.totalXp : 0;

  if (state?.kind === "account") {
    return (
      <div className="flex flex-col gap-4" data-testid="account-signed-in">
        <Card chunky className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <LevelBadge xp={xp} size={56} />
            <div className="min-w-0">
              <p className="display-text text-2xl">{t("signedInTitle")}</p>
              <p className="truncate text-sm text-muted" dir="ltr" data-testid="account-email">
                {state.email ?? t("googleAccount")}
              </p>
            </div>
          </div>
          <XpBar xp={xp} />
          <p className="text-sm">{t("signedInBody")}</p>
        </Card>
        <ButtonLink href="/profile" tone="sunflower" size="lg" block>
          {t("toProfile")}
        </ButtonLink>
        <Button tone="paper" size="md" block onClick={() => void signOut(locale)} data-testid="sign-out">
          {t("signOut")}
        </Button>
      </div>
    );
  }

  if (sentTo) {
    return (
      <div className="flex flex-col items-center gap-4 text-center" data-testid="link-sent">
        <Kassa mood="laughing" size={120} label={tc("kassa")} />
        <h2 className="display-text text-3xl">{t("checkEmail")}</h2>
        <p>
          {t("sentTo")} <bdi className="font-bold" dir="ltr">{sentTo}</bdi>
        </p>
        <p className="text-sm text-muted">{t("sameBrowser")}</p>
        <Button tone="paper" size="md" onClick={() => { setSentTo(null); setError(null); }}>
          {t("useAnother")}
        </Button>
      </div>
    );
  }

  const submit = async () => {
    const clean = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return setError(t("errors.invalid_email"));
    setBusy(true);
    setError(null);
    setExists(false);
    const r = mode === "save" && state?.kind === "guest" ? await saveProgressWithEmail(clean, locale) : await sendSignInLink(clean, locale);
    setBusy(false);
    if (r.ok) return setSentTo(clean);
    if (r.error === "email_exists") setExists(true);
    setError(t(`errors.${r.error}`));
  };

  const isGuest = state?.kind === "guest";
  return (
    <div className="flex flex-col gap-4">
      <section className="flex items-end gap-3">
        <Kassa mood="cheeky" size={96} className="shrink-0" />
        <SpeechBubble>{mode === "save" ? t("pitchSave") : t("pitchSignIn")}</SpeechBubble>
      </section>

      {mode === "save" && (
        <ul className="grid grid-cols-3 gap-2 text-center text-sm font-bold" aria-label={t("perksLabel")}>
          {(["perkLevels", "perkDevices", "perkShop"] as const).map((k, i) => (
            <li key={k} className={`rounded-[16px] ink-border px-2 py-3 ${["bg-sunflower", "bg-chair", "bg-paper"][i]}`}>
              {t(k)}
            </li>
          ))}
        </ul>
      )}

      <div role="tablist" aria-label={t("modeLabel")} className="grid grid-cols-2 gap-2 rounded-[18px] ink-border bg-paper p-1">
        {(["save", "signin"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            disabled={m === "save" && state !== null && !isGuest}
            onClick={() => { setMode(m); setError(null); setExists(false); }}
            className={`min-h-11 rounded-[14px] font-bold disabled:opacity-40 ${mode === m ? "border-2 border-ink bg-sunflower" : ""}`}
            data-testid={`mode-${m}`}
          >
            {m === "save" ? t("tabSave") : t("tabSignIn")}
          </button>
        ))}
      </div>

      <Card chunky>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label htmlFor="email" className="font-bold">
            {t("emailLabel")}
          </label>
          <input
            id="email"
            type="email"
            dir="ltr"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            className="min-h-14 rounded-[14px] ink-border bg-cream px-3 text-lg"
            data-testid="email-input"
          />
          <p className="text-sm text-muted">{mode === "save" ? t("saveHelp") : t("signInHelp")}</p>
          <Button type="submit" tone="tomato" size="lg" block disabled={busy || state === null} data-testid="send-link">
            {busy ? t("sending") : mode === "save" ? t("sendSave") : t("sendSignIn")}
          </Button>
          {error && (
            <p role="alert" className="font-bold text-tomato">
              {error}
            </p>
          )}
          {exists && (
            <Button tone="paper" size="md" onClick={() => { setMode("signin"); setExists(false); setError(null); }} data-testid="switch-signin">
              {t("signInInstead")}
            </Button>
          )}
          {mode === "signin" && isGuest && <p className="text-sm font-semibold">{t("leaveGuest")}</p>}
        </form>
      </Card>

      {googleSignInEnabled() && (
        <>
          <p className="text-center text-sm text-muted">{t("or")}</p>
          <Button tone="paper" size="lg" block disabled={state === null} onClick={() => void continueWithGoogle(isGuest && mode === "save", locale).then((r) => !r.ok && setError(t(`errors.${r.error}`)))}>
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
              <circle cx="12" cy="12" r="10" fill="#FFFFFF" stroke="#2B1B17" strokeWidth="2" />
              <path d="M16.5 10.5H12v3h2.6a3 3 0 1 1-.9-3.4" fill="none" stroke="#2B1B17" strokeWidth="2" strokeLinecap="round" />
            </svg>
            {t("google")}
          </Button>
        </>
      )}

      <p className="text-center text-xs text-muted">{t("privacyNote")}</p>
    </div>
  );
}
