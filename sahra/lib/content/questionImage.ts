import { supabaseUrl } from "@/lib/supabase/env";

export const QUESTION_IMAGE_BUCKET = "question-images";
/** Uploads the admin may send (before resizing). */
export const IMAGE_UPLOAD_MAX_BYTES = 8 * 1024 * 1024;
export const IMAGE_UPLOAD_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

/** Public URL of a question's image (random file names, so nothing is guessable). */
export function questionImageUrl(path: string | null | undefined): string | null {
  if (!path || !supabaseUrl) return null;
  return `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/${QUESTION_IMAGE_BUCKET}/${path}`;
}
