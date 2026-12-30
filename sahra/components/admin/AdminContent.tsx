"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button, Card } from "@/components/ui";
import { formatNumber } from "@/lib/i18n/digits";
import { questionImageUrl } from "@/lib/content/questionImage";
import { ContentReadiness } from "./ContentReadiness";
import { ADMIN_TYPES, matchesFilter, UPLOAD_KINDS, type AdminType, type UploadKind } from "@/lib/admin/content";

type Row = Record<string, unknown> & { id: string; status: string };
type Status = "draft" | "approved" | "retired";
type Tab = "content" | "reports" | "upload";

async function json<T>(res: Promise<Response>): Promise<T> {
  return (await res).json();
}

/** Content admin: review drafts, resolve reports, upload CSV/JSON. */
export function AdminContent() {
  const t = useTranslations("admin");
  const [tab, setTab] = useState<Tab>("content");
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2" role="tablist">
        {(["content", "reports", "upload"] as const).map((x) => (
          <button
            key={x}
            type="button"
            role="tab"
            aria-selected={tab === x}
            onClick={() => setTab(x)}
            data-testid={`admin-tab-${x}`}
            className={`min-h-11 rounded-full px-4 font-bold ${tab === x ? "bg-sunflower ink-border-thick" : "bg-paper ink-border"}`}
          >
            {t(x === "content" ? "navContent" : x === "reports" ? "navReports" : "navUpload")}
          </button>
        ))}
      </div>
      {tab === "content" && <ContentReview />}
      {tab === "reports" && <Reports />}
      {tab === "upload" && <Upload />}
    </div>
  );
}

function ContentReview() {
  const t = useTranslations("admin");
  const locale = useLocale();
  const [type, setType] = useState<AdminType>("questions");
  const [status, setStatus] = useState<Status>("draft");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [sources, setSources] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [lang, setLang] = useState<"all" | "ar" | "en">("all");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [readyTick, setReadyTick] = useState(0);
  const shown = (rows ?? []).filter((r) => matchesFilter(r, { lang, q }));
  const chosen = shown.filter((r) => selected.has(r.id)).map((r) => r.id);

  const load = useCallback(async () => {
    const r = await json<{ ok: boolean; rows: Row[]; counts: Record<string, number> }>(
      fetch(`/api/admin/content?type=${type}&status=${status}`, { cache: "no-store" }),
    );
    if (r.ok) {
      setRows(r.rows);
      setCounts(r.counts);
      setSelected(new Set());
      setReadyTick((n) => n + 1);
    }
  }, [type, status]);

  useEffect(() => {
    // Loading data from the server when the filters change.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const errorText = (e?: string) =>
    e === "needs_source"
      ? t("needsSource")
      : e === "banned"
        ? t("banned")
        : e === "needs_image"
          ? t("needsImage")
          : e === "needs_credit"
            ? t("needsCredit")
            : e === "bad_image"
              ? t("badImage")
              : t("linkFailed");

  const act = async (id: string, action: "approve" | "retire" | "draft") => {
    setMessage(null);
    const sourceUrl = sources[id]?.trim() || undefined;
    const r = await json<{ ok: boolean; error?: string }>(
      fetch("/api/admin/content", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type, id, action, sourceUrl }) }),
    );
    if (!r.ok) setMessage(errorText(r.error));
    await load();
  };

  const bulk = async (action: "approve" | "retire" | "draft") => {
    if (!chosen.length) return;
    setBusy(true);
    setMessage(null);
    const r = await json<{ ok: boolean; applied?: number; skipped?: { needs_source: number; banned: number; needs_image: number } }>(
      fetch("/api/admin/content", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type, ids: chosen, action }) }),
    ).catch(() => ({ ok: false }) as { ok: false; applied?: number; skipped?: { needs_source: number; banned: number; needs_image: number } });
    setBusy(false);
    if (!r.ok) setMessage(t("linkFailed"));
    else {
      const parts = [t("bulkDone", { count: formatNumber(r.applied ?? 0, locale) })];
      if (r.skipped?.needs_source) parts.push(t("bulkSkippedSource", { count: formatNumber(r.skipped.needs_source, locale) }));
      if (r.skipped?.needs_image) parts.push(t("bulkSkippedImage", { count: formatNumber(r.skipped.needs_image, locale) }));
      if (r.skipped?.banned) parts.push(t("bulkSkippedBanned", { count: formatNumber(r.skipped.banned, locale) }));
      setMessage(parts.join(" "));
    }
    await load();
  };

  return (
    <div className="flex flex-col gap-4">
      <ContentReadiness
        refresh={readyTick}
        onPick={(x) => {
          setType(x);
          setStatus("draft");
        }}
      />
      <div className="flex flex-wrap gap-2">
        {(Object.keys(ADMIN_TYPES) as AdminType[]).map((x) => (
          <button
            key={x}
            type="button"
            aria-pressed={type === x}
            onClick={() => setType(x)}
            data-testid={`admin-type-${x}`}
            className={`min-h-11 rounded-full px-4 font-semibold ${type === x ? "bg-chair ink-border-thick" : "bg-paper ink-border"}`}
          >
            {t(`types.${x}`)}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {(["draft", "approved", "retired"] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={status === s}
            onClick={() => setStatus(s)}
            data-testid={`admin-status-${s}`}
            className={`min-h-11 rounded-full px-4 font-semibold ${status === s ? "bg-sunflower ink-border-thick" : "bg-paper ink-border"}`}
          >
            {t(`status.${s}`)} ({formatNumber(counts[s] ?? 0, locale)})
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t("filterLang")}
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value as "all" | "ar" | "en")}
            data-testid="admin-lang"
            className="min-h-11 rounded-[12px] ink-border bg-paper px-3"
          >
            <option value="all">{t("langAll")}</option>
            <option value="ar">{t("langAr")}</option>
            <option value="en">{t("langEn")}</option>
          </select>
        </label>
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm font-semibold">
          {t("search")}
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("searchPlaceholder")}
            data-testid="admin-search"
            dir="auto"
            className="min-h-11 rounded-[12px] ink-border bg-paper px-3"
          />
        </label>
        <span className="pb-2 text-sm text-muted" data-testid="admin-shown">
          {t("shownCount", { shown: formatNumber(shown.length, locale), total: formatNumber(rows?.length ?? 0, locale) })}
        </span>
      </div>
      {shown.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-[20px] ink-border bg-paper p-3" data-testid="admin-bulk">
          <Button
            tone="paper"
            size="md"
            onClick={() => setSelected(chosen.length === shown.length ? new Set() : new Set(shown.map((r) => r.id)))}
            data-testid="admin-select-all"
          >
            {chosen.length === shown.length ? t("selectNone") : t("selectAll")}
          </Button>
          <span className="font-semibold" data-testid="admin-selected">
            {t("selectedCount", { count: formatNumber(chosen.length, locale) })}
          </span>
          {status !== "approved" && (
            <Button tone="chair" size="md" disabled={busy || !chosen.length} onClick={() => void bulk("approve")} data-testid="bulk-approve">
              {t("bulkApprove")}
            </Button>
          )}
          {status !== "retired" && (
            <Button tone="paper" size="md" disabled={busy || !chosen.length} onClick={() => void bulk("retire")} data-testid="bulk-retire">
              {t("bulkRetire")}
            </Button>
          )}
          {status !== "draft" && (
            <Button tone="paper" size="md" disabled={busy || !chosen.length} onClick={() => void bulk("draft")} data-testid="bulk-draft">
              {t("bulkDraft")}
            </Button>
          )}
        </div>
      )}
      {message && (
        <p role="alert" className="font-bold text-tomato" data-testid="admin-message">
          {message}
        </p>
      )}
      {rows && rows.length === 0 && <p className="text-muted">{t("empty")}</p>}
      <ul className="flex flex-col gap-3" data-testid="admin-rows">
        {shown.map((r) => (
          <li key={r.id} data-testid={`row-${r.id}`}>
            <Card className={`flex flex-col gap-2 ${selected.has(r.id) ? "ink-border-thick" : ""}`}>
              <label className="flex min-h-11 items-center gap-2 self-start font-semibold">
                <input
                  type="checkbox"
                  className="size-6 accent-[#12A6A0]"
                  checked={selected.has(r.id)}
                  onChange={(e) =>
                    setSelected((all) => {
                      const next = new Set(all);
                      if (e.target.checked) next.add(r.id);
                      else next.delete(r.id);
                      return next;
                    })
                  }
                  data-testid={`select-${r.id}`}
                />
                {t("select")}
              </label>
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted" dir="ltr">
                <code>{String(r.id).slice(0, 36)}</code>
                {["category", "difficulty", "event", "mood", "mood_min", "lang"].map((k) =>
                  r[k] !== undefined ? <span key={k}>· {String(r[k])}</span> : null,
                )}
              </div>
              <p className="text-lg font-bold" lang="ar" dir="auto">
                {String(r.question ?? r.text ?? r.title ?? r.word ?? "")}
              </p>
              {Array.isArray(r.options) && (
                <p dir="auto">
                  {(r.options as string[]).join(" · ")}
                  {typeof r.answer_index === "number" && (
                    <>
                      {" "}
                      — <strong>{t("answer", { answer: (r.options as string[])[r.answer_index] })}</strong>
                    </>
                  )}
                </p>
              )}
              {Array.isArray(r.items) && (
                <p dir="auto">{(r.items as { name: string; aliases: string[] }[]).map((it) => (it.aliases.length ? `${it.name} (${it.aliases.join(" / ")})` : it.name)).join(" · ")}</p>
              )}
              {Array.isArray(r.regions) && (
                <svg viewBox={`0 0 ${Number(r.width)} ${Number(r.height)}`} className="max-h-80 w-full" role="img" aria-label={String(r.title)}>
                  {(r.regions as { id: string; name: string; path: string; cx: number; cy: number }[]).map((g) => (
                    <path key={g.id} d={g.path} fill="#FFC93C" stroke="#2B1B17" strokeWidth={2} />
                  ))}
                  {(r.regions as { id: string; name: string; path: string; cx: number; cy: number }[]).map((g) => (
                    <text key={g.id} x={g.cx} y={g.cy} textAnchor="middle" fontSize={16} fontWeight={700} fill="#2B1B17">
                      {g.name}
                    </text>
                  ))}
                </svg>
              )}
              {typeof r.answer === "string" && (
                <p dir="auto">
                  <strong>{t("answer", { answer: r.answer })}</strong>
                  {Array.isArray(r.decoys) && <> · {(r.decoys as string[]).join(" · ")}</>}
                </p>
              )}
              {type === "questions" && <QuestionImageAdmin row={r} onDone={load} onError={(e) => setMessage(errorText(e))} />}
              {(type === "questions" || type === "bluff" || type === "lists" || type === "maps") && (
                <label className="flex flex-col gap-1 text-sm">
                  {t("source")}
                  <input
                    dir="ltr"
                    defaultValue={(r.source_url as string) ?? ""}
                    placeholder={t("sourcePlaceholder")}
                    onChange={(e) => setSources((s) => ({ ...s, [r.id]: e.target.value }))}
                    className="min-h-11 rounded-[12px] ink-border bg-cream px-3"
                  />
                </label>
              )}
              <div className="flex flex-wrap gap-2">
                {r.status !== "approved" && (
                  <Button tone="chair" size="md" onClick={() => act(r.id, "approve")} data-testid={`approve-${r.id}`}>
                    {t("approve")}
                  </Button>
                )}
                {r.status !== "retired" && (
                  <Button tone="paper" size="md" onClick={() => act(r.id, "retire")}>
                    {t("retire")}
                  </Button>
                )}
                {r.status !== "draft" && (
                  <Button tone="paper" size="md" onClick={() => act(r.id, "draft")}>
                    {t("toDraft")}
                  </Button>
                )}
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}

type ReportItem = {
  id: string;
  question: string;
  options: string[];
  answer_index: number;
  source_url: string | null;
  status: string;
  times_shown: number;
  times_correct: number;
  reports: number;
  reasons: string[];
};

function Reports() {
  const t = useTranslations("admin");
  const locale = useLocale();
  const [items, setItems] = useState<ReportItem[] | null>(null);
  const load = useCallback(async () => {
    const r = await json<{ ok: boolean; items: ReportItem[] }>(fetch("/api/admin/reports", { cache: "no-store" }));
    if (r.ok) setItems(r.items);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  const act = async (questionId: string, action: "resolve" | "retire") => {
    await fetch("/api/admin/reports", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ questionId, action }) });
    await load();
  };
  if (!items) return null;
  if (!items.length) return <p className="text-muted">{t("noReports")}</p>;
  return (
    <ul className="flex flex-col gap-3" data-testid="reports">
      {items.map((q) => (
        <li key={q.id} data-testid={`report-${q.id}`}>
          <Card className="flex flex-col gap-2">
            <p className="font-bold text-tomato">{t("reportsCount", { count: formatNumber(q.reports, locale) })}</p>
            <p className="text-lg font-bold" lang="ar" dir="rtl">
              {q.question}
            </p>
            <p dir="auto">
              {q.options.join(" · ")} — <strong>{t("answer", { answer: q.options[q.answer_index] })}</strong>
            </p>
            <p className="text-sm text-muted">
              {t("reportsStats", { shown: formatNumber(q.times_shown, locale), correct: formatNumber(q.times_correct, locale) })}
            </p>
            {q.source_url && (
              <a href={q.source_url} target="_blank" rel="noreferrer" className="text-sm underline" dir="ltr">
                {q.source_url}
              </a>
            )}
            <div className="flex flex-wrap gap-2">
              <Button tone="chair" size="md" onClick={() => act(q.id, "resolve")} data-testid={`resolve-${q.id}`}>
                {t("resolve")}
              </Button>
              <Button tone="tomato" size="md" onClick={() => act(q.id, "retire")} data-testid={`retire-${q.id}`}>
                {t("retireQuestion")}
              </Button>
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}

type UploadResult = {
  imported: number;
  errors: { row: number; message: string; sheet?: string }[];
  sheets?: { kind: UploadKind; sheet: string; imported: number; errors: number }[];
};

function Upload() {
  const t = useTranslations("admin");
  const locale = useLocale();
  const [kind, setKind] = useState<UploadKind>("questions");
  const [format, setFormat] = useState<"json" | "csv" | "xlsx">("json");
  const [fileName, setFileName] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [result, setResult] = useState<UploadResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="display-text text-2xl">{t("uploadTitle")}</h2>
      <p className="text-sm text-muted">{t("uploadHelp")}</p>
      <div className="flex flex-wrap items-center gap-3 rounded-[16px] ink-border bg-cream p-3">
        <p className="text-sm">{t("xlsxHelp")}</p>
        <a href="/api/admin/content/sheet" download className="inline-flex min-h-11 items-center rounded-full ink-border bg-sunflower px-4 font-bold" data-testid="content-xlsx">
          {t("xlsxDownloadAll")}
        </a>
        <a href="/api/admin/questions/sheet" download className="inline-flex min-h-11 items-center rounded-full ink-border bg-paper px-4 font-bold" data-testid="questions-xlsx">
          {t("xlsxDownload")}
        </a>
      </div>
      <p className="text-sm text-muted" dir="ltr">
        {t("csvColumns")}
      </p>
      <div className="flex flex-wrap gap-4">
        <label className="flex flex-col gap-1 font-bold">
          {t("kind")}
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as UploadKind);

            }} className="min-h-11 rounded-[12px] ink-border bg-cream px-3" data-testid="upload-kind">
            {UPLOAD_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`types.${k}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 font-bold">
          {t("format")}
          <select value={format} onChange={(e) => setFormat(e.target.value as "json" | "csv" | "xlsx")} className="min-h-11 rounded-[12px] ink-border bg-cream px-3" data-testid="upload-format">
            <option value="json">JSON</option>
            <option value="csv">CSV</option>
            <option value="xlsx">Excel (.xlsx)</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 font-bold">
          {t("file")}
          <input
            type="file"
            accept=".json,.csv,.xlsx,application/json,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (f.name.toLowerCase().endsWith(".xlsx")) {
                // Sent as base64; the server reads the question sheet.
                const bytes = new Uint8Array(await f.arrayBuffer());
                let bin = "";
                for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
                setText(btoa(bin));
                setFormat("xlsx");
                setFileName(f.name);
                return;
              }
              setFileName(null);
              setText(await f.text());
              if (f.name.endsWith(".csv")) setFormat("csv");
              if (f.name.endsWith(".json")) setFormat("json");
            }}
            className="min-h-11"
            data-testid="upload-file"
          />
        </label>
      </div>
      <label className="flex flex-col gap-1 font-bold">
        {format === "xlsx" ? t("xlsxLabel") : t("paste")}
        {format === "xlsx" ? (
          <span className="flex flex-col gap-1 rounded-[12px] ink-border bg-cream p-3 font-normal" data-testid="upload-xlsx-name">
            <span>{fileName ? t("xlsxChosen", { name: fileName }) : t("xlsxPick")}</span>
            <span className="text-sm text-muted">{t("xlsxKindNote")}</span>
          </span>
        ) : (
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} dir="auto" className="rounded-[12px] ink-border bg-cream p-3 font-mono text-sm" data-testid="upload-text" />
        )}
      </label>
      <Button
        tone="sunflower"
        size="md"
        className="self-start"
        disabled={!text.trim()}
        data-testid="upload-submit"
        onClick={async () => {
          setError(null);
          setResult(null);
          const r = await json<UploadResult & { ok: boolean; error?: string }>(
            fetch("/api/admin/upload", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, format, text }) }),
          );
          if (r.ok) setResult({ imported: r.imported, errors: r.errors, sheets: r.sheets });
          else setError(r.error === "unreadable" ? t("unreadable") : t("linkFailed"));
        }}
      >
        {t("upload")}
      </Button>
      {error && (
        <p role="alert" className="font-bold text-tomato">
          {error}
        </p>
      )}
      {result && (
        <div role="status" className="flex flex-col gap-2" data-testid="upload-result">
          <p className="font-bold">{t("uploaded", { count: formatNumber(result.imported, locale) })}</p>
          {result.sheets && (
            <ul className="flex flex-col gap-1 text-sm" data-testid="upload-sheets">
              {result.sheets.map((x) => (
                <li key={x.kind} data-testid={`upload-sheet-${x.kind}`}>
                  <span className="font-bold">{t(`types.${x.kind}`)}</span>
                  {": "}
                  {t("sheetResult", { imported: formatNumber(x.imported, locale), errors: formatNumber(x.errors, locale) })}
                </li>
              ))}
            </ul>
          )}
          {result.errors.length > 0 && (
            <>
              <p className="font-bold text-tomato">{t("uploadErrors", { count: formatNumber(result.errors.length, locale) })}</p>
              <ul className="text-sm" dir="ltr">
                {result.errors.slice(0, 20).map((e, i) => (
                  <li key={i}>
                    {e.sheet ? `${e.sheet} ` : ""}#{e.row}: {e.message}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </Card>
  );
}

/** A question's picture in the admin: preview, upload (with its credit) or remove. */
function QuestionImageAdmin({ row, onDone, onError }: { row: Row; onDone: () => Promise<void>; onError: (e?: string) => void }) {
  const t = useTranslations("admin");
  const [busy, setBusy] = useState(false);
  const url = questionImageUrl(row.image_path as string | null);
  const send = async (form: HTMLFormElement) => {
    setBusy(true);
    const r = await json<{ ok: boolean; error?: string }>(fetch(`/api/admin/questions/${row.id}/image`, { method: "POST", body: new FormData(form) })).catch(
      () => ({ ok: false }) as { ok: boolean; error?: string },
    );
    setBusy(false);
    if (!r.ok) onError(r.error);
    await onDone();
  };
  const remove = async () => {
    setBusy(true);
    await fetch(`/api/admin/questions/${row.id}/image`, { method: "DELETE" });
    setBusy(false);
    await onDone();
  };
  return (
    <div className="flex flex-col gap-2 rounded-[16px] ink-border bg-cream p-3" data-testid={`image-admin-${row.id}`}>
      <span className="text-sm font-bold">{t("image")}</span>
      {url ? (
        <div className="flex flex-col gap-1">
          {/* eslint-disable-next-line @next/next/no-img-element -- admin preview of a stored image */}
          <img src={url} alt={t("image")} className="max-h-48 self-start rounded-[12px] ink-border object-contain" data-testid={`image-preview-${row.id}`} />
          <span className="text-xs text-muted" dir="auto">
            {String(row.image_credit ?? "")}
          </span>
          <Button tone="paper" size="md" className="self-start" disabled={busy} onClick={() => void remove()} data-testid={`image-remove-${row.id}`}>
            {t("imageRemove")}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted">{t("imageNone")}</p>
      )}
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send(e.currentTarget);
        }}
      >
        <p className="text-xs text-muted">{t("imageHelp")}</p>
        <label className="flex flex-col gap-1 text-sm">
          {t("imageFile")}
          <input type="file" name="file" accept="image/jpeg,image/png,image/webp" required className="min-h-11" data-testid={`image-file-${row.id}`} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t("imageCredit")}
          <input
            name="credit"
            required
            maxLength={200}
            dir="auto"
            defaultValue={String(row.image_credit ?? "")}
            placeholder={t("imageCreditPlaceholder")}
            className="min-h-11 rounded-[12px] ink-border bg-paper px-3"
            data-testid={`image-credit-${row.id}`}
          />
        </label>
        <Button tone="sunflower" size="md" type="submit" className="self-start" disabled={busy} data-testid={`image-upload-${row.id}`}>
          {t("imageUpload")}
        </Button>
      </form>
    </div>
  );
}
