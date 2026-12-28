"use client";

import { getBrowserSupabase } from "@/lib/supabase/client";
import { ensureGuestSession } from "@/lib/supabase/session";

/**
 * Player accounts on top of Supabase Auth.
 *
 * - A guest (anonymous user) who adds an email keeps the SAME user id: `updateUser({ email })`
 *   sends a confirmation link, and once it's opened the account is no longer anonymous, so all
 *   XP, levels, scores and titles stay. Google works the same way through `linkIdentity`
 *   (needs `enable_manual_linking`).
 * - Someone who already has an account signs in with a one-time email link (`signInWithOtp`).
 *   The guest progress on this device is then left behind (accounts are never merged).
 * - Links finish at /auth/callback?next=/profile. PKCE: open the link in the same browser.
 */

export type AccountResult =
  | { ok: true }
  | { ok: false; error: "unconfigured" | "email_exists" | "rate_limited" | "invalid_email" | "generic" };

export function googleSignInEnabled(): boolean {
  return process.env.NEXT_PUBLIC_GOOGLE_SIGN_IN === "1";
}

function callbackUrl(locale: string): string {
  const prefix = locale === "en" ? "/en" : "";
  return `${window.location.origin}${prefix}/auth/callback?next=/profile`;
}

function mapError(e: { code?: string; status?: number; message?: string } | null): AccountResult {
  if (!e) return { ok: true };
  const code = e.code ?? "";
  if (code === "email_exists" || code === "user_already_exists" || /already (been )?registered/i.test(e.message ?? "")) {
    return { ok: false, error: "email_exists" };
  }
  if (e.status === 429 || code.includes("rate_limit")) return { ok: false, error: "rate_limited" };
  if (code === "email_address_invalid" || code === "validation_failed") return { ok: false, error: "invalid_email" };
  return { ok: false, error: "generic" };
}

export type AccountState =
  | { kind: "unconfigured" }
  | { kind: "none" }
  | { kind: "guest"; pendingEmail: string | null }
  | { kind: "account"; email: string | null; provider: string | null };

export async function accountState(): Promise<AccountState> {
  // Shares the app's guest sign-in, so a first-time visitor here is a guest too (and can save).
  const session = await ensureGuestSession();
  if (session.status === "unconfigured") return { kind: "unconfigured" };
  if (session.status !== "ok") return { kind: "none" };
  const user = session.user;
  if (user.is_anonymous) return { kind: "guest", pendingEmail: user.new_email ?? null };
  return { kind: "account", email: user.email ?? null, provider: (user.app_metadata?.provider as string | undefined) ?? null };
}

/** Guest: attach an email to this guest account (keeps progress). Sends a confirmation link. */
export async function saveProgressWithEmail(email: string, locale: string): Promise<AccountResult> {
  const supabase = getBrowserSupabase();
  if (!supabase) return { ok: false, error: "unconfigured" };
  const { error } = await supabase.auth.updateUser({ email }, { emailRedirectTo: callbackUrl(locale) });
  return mapError(error);
}

/** Existing account (or a fresh device): send a one-time sign-in link. */
export async function sendSignInLink(email: string, locale: string): Promise<AccountResult> {
  const supabase = getBrowserSupabase();
  if (!supabase) return { ok: false, error: "unconfigured" };
  const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: callbackUrl(locale), shouldCreateUser: true } });
  return mapError(error);
}

/** Google: link to the guest account when there is one, else plain sign-in. Redirects away. */
export async function continueWithGoogle(asGuest: boolean, locale: string): Promise<AccountResult> {
  const supabase = getBrowserSupabase();
  if (!supabase) return { ok: false, error: "unconfigured" };
  const options = { redirectTo: callbackUrl(locale) };
  const { error } = asGuest
    ? await supabase.auth.linkIdentity({ provider: "google", options })
    : await supabase.auth.signInWithOAuth({ provider: "google", options });
  return mapError(error);
}

/** Signs out and reloads; the app then starts a fresh guest session. */
export async function signOut(locale: string): Promise<void> {
  await getBrowserSupabase()?.auth.signOut();
  window.location.assign(locale === "en" ? "/en" : "/");
}
