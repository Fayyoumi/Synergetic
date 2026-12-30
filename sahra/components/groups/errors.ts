import type { useTranslations } from "next-intl";
import type { GroupErrorCode } from "@/lib/groups/api";

const KNOWN = ["bad_name", "name_not_allowed", "too_many", "full", "past", "too_far", "not_found", "no_gathering"] as const;

/** The message for a group error code. */
export function groupError(t: ReturnType<typeof useTranslations<"groups">>, error: GroupErrorCode): string {
  return (KNOWN as readonly string[]).includes(error) ? t(`errors.${error as (typeof KNOWN)[number]}`) : t("errors.generic");
}
