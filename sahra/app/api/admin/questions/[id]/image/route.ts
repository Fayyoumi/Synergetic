import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import sharp from "sharp";
import { z } from "zod";
import { IMAGE_UPLOAD_MAX_BYTES, IMAGE_UPLOAD_TYPES, QUESTION_IMAGE_BUCKET, questionImageUrl } from "@/lib/content/questionImage";
import { adminContext } from "@/lib/server/admin";

const credit = z.string().trim().min(1).max(200);

async function current(db: Extract<Awaited<ReturnType<typeof adminContext>>, { ok: true }>["db"], id: string) {
  const { data } = await db.from("questions").select("id, status, image_path").eq("id", id).maybeSingle<{ id: string; status: string; image_path: string | null }>();
  return data;
}

/**
 * Attaches (or replaces) a question's picture. The admin sends an image they own or may use,
 * with its credit; it's resized to at most 1200×900 and stored as WebP under a random name.
 */
export async function POST(request: Request, { params }: RouteContext<"/api/admin/questions/[id]/image">) {
  const ctx = await adminContext();
  if (!ctx.ok) return ctx.response;
  const { id } = await params;
  const q = await current(ctx.db, id);
  if (!q) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const who = credit.safeParse(form?.get("credit"));
  if (!who.success) return NextResponse.json({ ok: false, error: "needs_credit" }, { status: 400 });
  if (!(file instanceof File) || !(IMAGE_UPLOAD_TYPES as readonly string[]).includes(file.type) || file.size > IMAGE_UPLOAD_MAX_BYTES) {
    return NextResponse.json({ ok: false, error: "bad_image" }, { status: 400 });
  }
  let webp: Buffer;
  try {
    webp = await sharp(Buffer.from(await file.arrayBuffer()))
      .rotate()
      .resize({ width: 1200, height: 900, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    return NextResponse.json({ ok: false, error: "bad_image" }, { status: 400 });
  }
  const path = `${randomUUID()}.webp`;
  const up = await ctx.db.storage.from(QUESTION_IMAGE_BUCKET).upload(path, webp, { contentType: "image/webp", cacheControl: "31536000" });
  if (up.error) return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  const { error } = await ctx.db.from("questions").update({ image_path: path, image_credit: who.data }).eq("id", id);
  if (error) {
    await ctx.db.storage.from(QUESTION_IMAGE_BUCKET).remove([path]);
    return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  }
  if (q.image_path) await ctx.db.storage.from(QUESTION_IMAGE_BUCKET).remove([q.image_path]);
  return NextResponse.json({ ok: true, imageUrl: questionImageUrl(path) });
}

/** Removes a question's picture. An approved picture question goes back to draft (it can't play without it). */
export async function DELETE(_request: Request, { params }: RouteContext<"/api/admin/questions/[id]/image">) {
  const ctx = await adminContext();
  if (!ctx.ok) return ctx.response;
  const { id } = await params;
  const q = await current(ctx.db, id);
  if (!q) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
  const { error } = await ctx.db
    .from("questions")
    .update({ image_path: null, image_credit: null, ...(q.status === "approved" ? { status: "draft" } : {}) })
    .eq("id", id);
  if (error) return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  if (q.image_path) await ctx.db.storage.from(QUESTION_IMAGE_BUCKET).remove([q.image_path]);
  return NextResponse.json({ ok: true });
}
