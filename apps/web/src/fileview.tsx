// D239: a file a task showed opens inside Ducter, never as a link to the home. The card's sheet
// of paper grows out of it (a shared element; a fade under reduced motion) and is read in the
// viewer that suits the file: a Markdown report as a document, a CSV as a table, text and source
// with their colours and line numbers, an HTML file as the page it is (sandboxed, page-frame.tsx;
// 看原文 shows its source), an SVG as a picture, a video playing; anything else says
// plainly that it can't be shown here and offers Save a copy. D242: a PDF's pages are drawn by
// pdf.js (fileview-pdf.tsx); ⌘F / Ctrl+F (or the head's magnifier) finds in a text, a report or a
// table, every match marked and the current one centred. The bytes come through this
// client's own fetch (the same keyed path the pictures use), the first FILE_VIEW_BYTES of a text,
// cut at a whole line; Save a copy takes the whole file to this device (the share sheet on a
// phone, a download elsewhere), never by sending the person to the home's address.
import { ANY_FILE, EXT_OF, FILE_VIEW_BYTES, FILE_VIEW_ROWS, fileLinkName, fileView, isImage, lookKind, pageReachesOut, pagesRef, parseTable, sizeWords, tableSep, viewText, type FileLook, type FileOpenError, type MediaRef } from "@ducter/protocol";
import { askFile, fileLinkSender } from "./filelink-ask.ts";
import type { JSX } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { A } from "./app.ts";
import { hlLines } from "./hl.ts";
import { markdownDoc } from "./markdown-doc.ts";
import { MarkdownHtml } from "./mermaid-view.tsx";
import { findAll, rangeOf, textMap } from "./fileview-find.ts";
import { PdfBody } from "./fileview-pdf.tsx";
import { PageBody, textWaits } from "./page-frame.tsx";
import { fileLook, mediaFetch } from "./media-fresh.ts";
import { openViewer } from "./media.tsx";
import { Player, primePlay } from "./player.tsx";
import { title } from "./store.ts";
import { Facts, IconBtn } from "./controls.tsx";
import { FileBadge } from "./filecard.tsx";
import { MemKeepAction, MemKeepTrouble } from "./mem-keep.tsx";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);
const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const handheld = () => typeof navigator !== "undefined" && /iPhone|iPad|Android/.test(navigator.userAgent);

/** Opens a file in the viewer, growing out of the card it was opened from. */
export function openFile(m: MediaRef, el?: HTMLElement) {
  // D1179: a video or a sound starts inside this tap.
  const plays = pagesRef(m) ? undefined : fileView(m);
  if (plays === "video" || plays === "audio") primePlay(m, plays === "audio", el);
  A.fileView = { ref: m, ...(el ? { from: el.getBoundingClientRect() } : {}) };
  A.changed();
}

// ---------- D356: a link to a file on the home or a worker ----------

fileLinkSender((f) => A.send(f));
let linkSeq = 0;
/** D1093: the file each link opened last, by the task it was tapped in and its path. */
const linkedLast = new Map<string, MediaRef>();

/** D1243: a linked picture opens where every picture does, among its task's own (the Mac's too). */
function showFile(ref: MediaRef, taskId?: string) {
  A.fileView = undefined;
  A.viewer = undefined;
  if (isImage(ref)) return openViewer(taskId ? { kind: "task", taskId } : { kind: "conv" }, ref);
  A.fileView = { ref };
  A.changed();
}
const shows = (id: string) => A.fileView?.ref.id === id || A.viewer?.items[A.viewer.index]?.id === id;

/**
 * Opens the file a link names: the home reads it from the task's own folders on the computer it
 * works on and keeps a copy, and the viewer opens on that. Until it answers the sheet says
 * Opening…; when it can't, the one line why (gone, outside the task's folders, too big, that
 * computer unreachable), never nothing.
 */
export function openFileLink(path: string, taskId?: string) {
  const n = ++linkSeq;
  const key = `${taskId ?? ""}\u0000${path}`;
  const last = linkedLast.get(key);
  if (last) {
    // D1093: the copy this link opened last shows at once; the home is asked again behind it, and
    // a newer copy replaces it (a file's id is its contents). A computer away leaves the copy shown;
    // a file gone or no longer Ducter's to open says so.
    A.fileLink = undefined;
    showFile(last, taskId);
    askFile(path, taskId).then(
      (ref) => {
        linkedLast.set(key, ref);
        if (linkSeq === n && ref.id !== last.id && shows(last.id)) showFile(ref, taskId);
      },
      (e: { error?: FileOpenError; message?: string }) => {
        if (e?.error !== "missing" && e?.error !== "outside" && e?.error !== "too_big") return;
        linkedLast.delete(key);
        if (linkSeq !== n || !shows(last.id)) return;
        A.fileView = undefined;
        A.viewer = undefined;
        A.fileLink = { path, n, ...(taskId ? { taskId } : {}), error: e.error };
        A.changed();
      },
    );
    return;
  }
  A.fileView = undefined;
  A.fileLink = { path, n, ...(taskId ? { taskId } : {}) };
  A.changed();
  askFile(path, taskId).then(
    (ref) => {
      linkedLast.set(key, ref);
      if (A.fileLink?.n !== n) return;
      A.fileLink = undefined;
      showFile(ref, taskId);
    },
    (e: { error?: FileOpenError; message?: string }) => {
      if (A.fileLink?.n !== n) return;
      A.fileLink = { ...A.fileLink, error: e?.error ?? "failed", ...(e?.message ? { message: e.message } : {}) };
      A.changed();
    },
  );
}

/** The task a link was tapped in: the one opened now (the home also finds it by the path). */
const shownIn = () => (A.route.name === "task" ? A.route.id : undefined);

/** A tap on a file link anywhere (the conversation, a task's words): the viewer, never the browser. */
export function onFileLinkClick(e: Pick<MouseEvent, "target" | "defaultPrevented" | "preventDefault">) {
  const a = (e.target as Element | null)?.closest?.<HTMLElement>("a[data-path]");
  if (!a?.dataset.path || e.defaultPrevented) return;
  e.preventDefault();
  openFileLink(a.dataset.path, shownIn());
}
if (typeof document !== "undefined") document.addEventListener("click", onFileLinkClick);

/** The sheet while a linked file comes, or why it didn't: its name, the path, one line. */
export function FileLinkSheet() {
  const l = A.fileLink!;
  const name = fileLinkName(l.path);
  const close = () => ((A.fileLink = undefined), A.changed());
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") e.preventDefault(), e.stopPropagation(), close();
    };
    addEventListener("keydown", k, true);
    return () => removeEventListener("keydown", k, true);
  }, []);
  const again = l.error === "offline" || l.error === "failed";
  return (
    <div class="fileview" role="dialog" aria-modal="true" aria-label={name}>
      <div class="scrim" onClick={close} />
      <article class="fv-sheet fv-k-link">
        <header class="fv-head">
          <span class="fv-grab" aria-hidden="true" />
          <div class="fv-title">
            <span class="nm" title={name}>
              {name}
            </span>
            <span class="meta fv-path" title={l.path}>
              {l.path}
            </span>
          </div>
          <button type="button" class="btn text icon fv-x" aria-label={t("media.close")} onClick={close}>
            <Cross />
          </button>
        </header>
        <div class="fv-body">
          {!l.error ? (
            <p class="fv-note quiet" aria-live="polite">
              {t("file.loading")}
            </p>
          ) : (
            <div class="fv-note" role="alert">
              <p>{l.error === "failed" ? (l.message ? `${t("file.failed")} ${l.message}` : t("file.failed")) : t(`file.link.${l.error}`)}</p>
              {again && (
                <button type="button" class="btn secondary sm" onClick={() => openFileLink(l.path, l.taskId)}>
                  <span class="lbl">{t("media.retry")}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </article>
    </div>
  );
}

/** What a file is called when it is saved. */
export function fileName(m: MediaRef): string {
  return m.name ?? `ducter-${m.id.slice(0, 8)}.${EXT_OF[m.type] ?? "bin"}`;
}

/** The literal kind a person reads in the header: MD, CSV, PDF. */
const kindWord = (m: MediaRef) => (fileName(m).split(".").pop() ?? "").toUpperCase().slice(0, 5);

/** The first `limit` bytes of a file (all of it when it is smaller), and its whole size. */
export async function readHead(m: MediaRef, limit: number, signal: AbortSignal): Promise<Uint8Array> {
  const res = await mediaFetch(m, { signal });
  if (!res.ok || !res.body) throw new Error(String(res.status));
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  try {
    while (n < limit) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      n += value.length;
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
  const out = new Uint8Array(Math.min(n, limit));
  let at = 0;
  for (const p of parts) {
    const take = Math.min(p.length, out.length - at);
    out.set(p.subarray(0, take), at);
    at += take;
    if (at >= out.length) break;
  }
  return out;
}

/** Save a copy: the whole file onto this device. A phone's share sheet (Save to Files, AirDrop, an app), else a download. */
export async function saveCopy(m: MediaRef) {
  try {
    const blob = await (await mediaFetch(m)).blob();
    const name = fileName(m);
    const file = new File([blob], name, { type: m.type });
    const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
    if (handheld() && typeof nav.share === "function" && (!nav.canShare || nav.canShare({ files: [file] }))) {
      try {
        return void (await nav.share({ files: [file] }));
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
      }
    }
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 30_000);
  } catch {
    A.toast(t("file.failed"));
  }
}

type Loaded = { state: "loading" } | { state: "failed" } | { state: "ready"; text?: string; cut?: boolean; pic?: string };

/** `hold`: not yet (D920: a page's text waits until its frame has drawn it). */
function useFile(m: MediaRef, again: number, hold = false): Loaded {
  const kind = fileView(m);
  const own = kind === "video" || kind === "audio" || kind === "none" || kind === "pdf";
  const [got, setGot] = useState<Loaded>({ state: own ? "ready" : "loading" });
  useEffect(() => {
    if (own || hold) return;
    const ac = new AbortController();
    let pic: string | undefined;
    setGot({ state: "loading" });
    (async () => {
      try {
        if (kind === "picture") {
          const b = await (await mediaFetch(m, { signal: ac.signal })).blob();
          pic = URL.createObjectURL(b);
          return setGot({ state: "ready", pic });
        }
        const bytes = await readHead(m, FILE_VIEW_BYTES, ac.signal);
        setGot({ state: "ready", ...viewText(bytes, m.bytes) });
      } catch {
        if (!ac.signal.aborted) setGot({ state: "failed" });
      }
    })();
    return () => {
      ac.abort();
      if (pic) URL.revokeObjectURL(pic);
    };
  }, [m.id, again, hold]);
  return got;
}

// ---------- the drawn marks ----------

const Cross = () => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
    <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
  </svg>
);

const Lens = () => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
    <circle cx="8.6" cy="8.6" r="5" />
    <path d="M12.4 12.4l4.2 4.2" />
  </svg>
);

/** D567: 铺满 / Fill the window: corners going out; back to its size: corners coming in. */
const FillMark = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d={on ? "M8 3.5V8H3.5M12 3.5V8h4.5M8 16.5V12H3.5M12 16.5V12h4.5" : "M3.5 8V3.5H8M16.5 8V3.5H12M3.5 12v4.5H8M16.5 12v4.5H12"} />
  </svg>
);

// ---------- D567: the whole window, remembered per kind ----------

const FILL_KEY = "ducter.fileview.fill";
/** The kinds the person last chose to read filling the window (a report opens filled after they chose it once). */
function filled(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(FILL_KEY) ?? "{}") as Record<string, boolean>;
  } catch {
    return {};
  }
}
function rememberFill(kind: string, on: boolean) {
  try {
    localStorage.setItem(FILL_KEY, JSON.stringify({ ...filled(), [kind]: on }));
  } catch {}
}
/** A phone's sheet is the whole screen already: nothing to fill. */
const fullAlready = () => typeof matchMedia !== "undefined" && matchMedia("(max-width: 699px), (max-height: 639px)").matches;

/**
 * D567: a wide table or code block scrolls on its own; its edges fade where more of it is out of
 * view (the start's fade gives way to the sticky first column's ledge). Kept true as it scrolls and
 * as the sheet changes size.
 */
function useEdges(root: { current: HTMLElement | null }, deps: unknown[]) {
  useEffect(() => {
    const box = root.current;
    if (!box) return;
    const wide = [...box.querySelectorAll<HTMLElement>(".md-table, pre, .fv-table")];
    const mark = (el: HTMLElement) => {
      const max = el.scrollWidth - el.clientWidth;
      el.classList.toggle("fade-s", el.scrollLeft > 1);
      el.classList.toggle("fade-e", max > 1 && el.scrollLeft < max - 1);
    };
    const on = (e: Event) => mark(e.currentTarget as HTMLElement);
    for (const el of wide) mark(el), el.addEventListener("scroll", on, { passive: true });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => wide.forEach(mark)) : undefined;
    ro?.observe(box);
    return () => {
      for (const el of wide) el.removeEventListener("scroll", on);
      ro?.disconnect();
    };
  }, deps);
}

const Chevron = ({ up }: { up?: boolean }) => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d={up ? "M5.5 12.5L10 8l4.5 4.5" : "M5.5 7.5L10 12l4.5-4.5"} />
  </svg>
);

// ---------- the bodies ----------

/** Text and source with their colours and line numbers; drawn in blocks the browser skips while they are out of view. */
function TextBody({ text, name }: { text: string; name: string }) {
  const html = useMemo(() => hlLines(text, name), [text, name]);
  const blocks: string[][] = [];
  for (let i = 0; i < html.length; i += 300) blocks.push(html.slice(i, i + 300));
  const digits = String(html.length).length;
  // D1180: a change reads as one: what it adds and takes away on their own ground, as the workbench draws them.
  const diff = /\.(diff|patch)$/i.test(name);
  const raw = useMemo(() => (diff ? text.split("\n") : []), [text, diff]);
  const tint = (l: string) => (/^(\+\+\+|---) /.test(l) ? "" : l[0] === "+" ? " add" : l[0] === "-" ? " del" : l.startsWith("@@") ? " hunk" : "");
  return (
    <div class="code view fv-code" role="document" style={{ "--ln-w": `${digits + 1}ch` } as JSX.CSSProperties}>
      {blocks.map((b, k) => (
        <div class="fv-block" key={k} style={{ containIntrinsicSize: `auto ${b.length * 21}px` }}>
          {b.map((h, i) => (
            <div key={i} class={diff ? `cl${tint(raw[k * 300 + i] ?? "")}` : "cl"}>
              <span class="ln" aria-hidden="true">
                {k * 300 + i + 1}
              </span>
              <span class="tx" dangerouslySetInnerHTML={{ __html: h || " " }} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function TableBody({ text, name }: { text: string; name: string }) {
  const { rows, more } = useMemo(() => parseTable(text, tableSep(name), FILE_VIEW_ROWS), [text, name]);
  const [head, ...body] = rows;
  const cols = Math.max(0, ...rows.map((r) => r.length));
  const pad = (r: string[]) => Array.from({ length: cols }, (_, k) => r[k] ?? "");
  const num = (s: string) => /^-?[\d.,]+%?$/.test(s.trim()) && s.trim() !== "";
  // A column of numbers lines up on the right, its heading with it.
  const numCol = Array.from({ length: cols }, (_, k) => body.length > 0 && body.every((r) => !r[k] || num(r[k]!)) && body.some((r) => r[k]));
  // D567: each column as wide as what it holds (its first 200 rows; a wide character counts two),
  // between 4 and 32 characters, longer words wrapping inside; the first column stays while the rest
  // scroll when it names the rows (words, not numbers).
  const widths = useMemo(() => {
    const len = (s: string) => {
      let n = 0;
      for (const ch of s) n += ch.charCodeAt(0) > 0x2e7f ? 2 : 1;
      return n;
    };
    // The heading row is bold: a little wider for the same letters.
    return Array.from({ length: cols }, (_, k) => Math.min(32, Math.max(4, ...rows.slice(0, 200).map((r, i) => Math.ceil(len((r[k] ?? "").split("\n")[0]!) * (i === 0 ? 1.15 : 1))))));
  }, [rows, cols]);
  const key = cols > 2 && !numCol[0];
  return (
    <>
      <div class={`fv-table${key ? " key" : ""}`} role="region" aria-label={name} tabIndex={0}>
        <table style={{ width: `calc(${widths.reduce((a, b) => a + b, 0)}ch + ${cols * 25}px)` }}>
          <colgroup>
            {widths.map((w, k) => (
              <col key={k} style={{ width: `calc(${w}ch + 25px)` }} />
            ))}
          </colgroup>
          {head && (
            <thead>
              <tr>
                {pad(head).map((c, k) => (
                  <th key={k} class={numCol[k] ? "num" : undefined}>{c}</th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {body.map((r, i) => (
              <tr key={i}>
                {pad(r).map((c, k) => (
                  <td key={k} class={numCol[k] ? "num" : undefined}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {more && <p class="fv-cut">{t("file.rowsCut", FILE_VIEW_ROWS)}</p>}
    </>
  );
}

/** D1180: what's inside an archive: read, never unpacked; Save a copy has the files. */
function ArchiveBody({ l }: { l: Extract<FileLook, { kind: "archive" }> }) {
  return (
    <div class="fv-list" role="list">
      {l.files.map((f, i) => (
        <div class="fv-li" role="listitem" key={i}>
          <FileBadge m={{ type: "application/octet-stream", name: f.path.split("/").pop()! }} size={20} />
          <span class="p">{f.path}</span>
          <span class="sz">{sizeWords(f.bytes)}</span>
        </div>
      ))}
      {l.n > l.files.length && <p class="fv-cut">{t("file.more", l.n - l.files.length)}</p>}
    </div>
  );
}

function NoneBody({ m, said }: { m: MediaRef; said?: string }) {
  return (
    <div class="fv-none">
      <div class="fv-paper" aria-hidden="true">
        <FileBadge m={m} size={48} />
        <span class="kind">{kindWord(m)}</span>
      </div>
      <p>{said ?? t(m.type === ANY_FILE ? "file.none.kept" : "file.none")}</p>
      <button type="button" class="btn primary" onClick={() => void saveCopy(m)}>
        <span class="lbl">{t("file.save")}</span>
      </button>
    </div>
  );
}

// ---------- the viewer ----------

export function FileViewer() {
  const fv = A.fileView;
  const sheet = useRef<HTMLElement>(null);
  const [again, setAgain] = useState(0);
  const [source, setSource] = useState(false);
  const [closing, setClosing] = useState(false);
  const [drag, setDrag] = useState(0);
  const [copied, setCopied] = useState(false);
  const [pages, setPages] = useState(0);
  const [pdfFailed, setPdfFailed] = useState(false);
  const [find, setFind] = useState<{ q: string; at: number } | null>(null);
  const [hits, setHits] = useState(0);
  const findBox = useRef<HTMLInputElement>(null);
  const bodyEl = useRef<HTMLDivElement>(null);
  const m = fv!.ref;
  // D439: an Office file shown with its PDF reads as its pages; Save keeps the file itself.
  const asPdf = pagesRef(m) as MediaRef | undefined;
  const kind = asPdf ? "pdf" : fileView(m);
  // D920: a page's frame goes up at once and fetches the page itself; its text (for
  // 看原文, Find and the line about parts that don't load) comes after the frame has drawn it, so the
  // file isn't fetched twice over one line before anything shows.
  const [drawnFor, setDrawnFor] = useState("");
  const got = useFile(m, again, textWaits(kind, source, drawnFor === m.id));
  const name = fileName(m);
  const [inside, setInside] = useState<Extract<FileLook, { kind: "archive" }> | "none" | undefined>();
  useEffect(() => {
    if (lookKind(m) !== "archive") return setInside("none");
    let gone = false;
    setInside(undefined);
    fileLook(m).then((l) => !gone && setInside(l.kind === "archive" ? l : "none"), () => !gone && setInside("none"));
    return () => void (gone = true);
  }, [m.id]);
  // D567: 铺满 / Fill the window, as the person last chose for this kind of file.
  const [fill, setFill] = useState(() => kind !== "none" && !!filled()[kind]);
  const fillFrom = useRef<DOMRect | null>(null);
  const toggleFill = () => {
    if (kind === "none" || fullAlready()) return;
    fillFrom.current = sheet.current?.getBoundingClientRect() ?? null;
    setFill((f) => (rememberFill(kind, !f), !f));
  };
  // The sheet moves from its size to the window's (and back) as one piece.
  useLayoutEffect(() => {
    const el = sheet.current;
    const from = fillFrom.current;
    fillFrom.current = null;
    if (!el || !from || reduced()) return;
    const r = el.getBoundingClientRect();
    el.animate(
      [{ transform: `translate(${from.left - r.left}px, ${from.top - r.top}px) scale(${from.width / r.width}, ${from.height / r.height})` }, { transform: "none" }],
      { duration: 240, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    );
  }, [fill]);

  const close = () => {
    if (closing) return;
    const done = () => ((A.fileView = undefined), A.changed());
    const el = sheet.current;
    const card = document.querySelector<HTMLElement>(`[data-file="${m.id}"]`);
    const to = card?.getBoundingClientRect();
    setClosing(true);
    if (!el || reduced() || !to || to.bottom < 0 || to.top > innerHeight) return void setTimeout(done, reduced() ? 0 : 170);
    const r = el.getBoundingClientRect();
    el.animate(
      [
        { transform: `translateY(${drag}px)`, borderRadius: getComputedStyle(el).borderRadius },
        { transform: `translate(${to.left - r.left}px, ${to.top - r.top}px) scale(${to.width / r.width}, ${to.height / r.height})`, borderRadius: "14px" },
      ],
      { duration: 240, easing: "cubic-bezier(0.3, 0.7, 0.2, 1)", fill: "forwards" },
    ).onfinish = done;
  };

  // Grows out of the card (a shared element): the sheet starts at the card's box and settles.
  useLayoutEffect(() => {
    const el = sheet.current;
    const from = fv?.from;
    if (!el || !from || reduced()) return;
    const r = el.getBoundingClientRect();
    el.animate(
      [
        { transform: `translate(${from.left - r.left}px, ${from.top - r.top}px) scale(${from.width / r.width}, ${from.height / r.height})`, borderRadius: "14px" },
        { transform: "none" },
      ],
      { duration: 320, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    );
    fv!.from = undefined;
  }, []);

  const text0 = got.state === "ready" ? got.text : undefined;
  // A page is found in its source: the frame is the page's own, out of this window's reach.
  const findable = text0 != null && (kind === "markdown" || kind === "table" || kind === "text" || (kind === "page" && source));
  const openFind = () => {
    if (!findable) return;
    setFind((f) => f ?? { q: "", at: 0 });
    requestAnimationFrame(() => (findBox.current?.focus(), findBox.current?.select()));
  };
  const step = (d: number) => setFind((f) => (f && hits ? { ...f, at: (f.at + d + hits) % hits } : f));
  // What the key handler reads now, not as of its last render (two quick Esc presses).
  const finding = useRef(false);
  finding.current = !!find;
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "f" && findable) return void (e.preventDefault(), e.stopPropagation(), openFind());
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "g" && finding.current) return void (e.preventDefault(), step(e.shiftKey ? -1 : 1));
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !e.isComposing) return void (e.preventDefault(), e.stopPropagation(), toggleFill());
      // Esc closes the find field first, then the file.
      if (e.key === "Escape" && finding.current) return void (e.preventDefault(), e.stopPropagation(), (finding.current = false), setFind(null));
      if (e.key === "Escape") e.preventDefault(), e.stopPropagation(), close();
    };
    addEventListener("keydown", k, true);
    return () => removeEventListener("keydown", k, true);
  });

  // Find: every match marked (the CSS Custom Highlight API), the current one centred. Where a
  // browser lacks it, the current match is selected instead.
  useEffect(() => {
    const reg = (globalThis as { CSS?: { highlights?: Map<string, unknown> } }).CSS?.highlights;
    const H = (globalThis as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
    const clear = () => (reg?.delete("fv-hit"), reg?.delete("fv-now"));
    const root = bodyEl.current;
    if (!find || !find.q || !root) return void (clear(), setHits(0));
    const map = textMap(root);
    const found = findAll(map.text, find.q);
    setHits(found.length);
    if (!found.length) return void clear();
    const at = Math.min(find.at, found.length - 1);
    const ranges = found.map(([a, b]) => rangeOf(map, a, b)).filter((r): r is Range => !!r);
    const now = ranges[at];
    if (reg && H) {
      reg.set("fv-hit", new H(...ranges));
      if (now) reg.set("fv-now", new H(now));
    } else if (now) {
      const sel = getSelection();
      sel?.removeAllRanges();
      sel?.addRange(now);
    }
    // Centre it: its line (drawn or not yet) first, then the words themselves.
    const line = now?.startContainer.parentElement?.closest<HTMLElement>(".cl, p, li, td, th, h1, h2, h3, h4, h5, h6, pre, blockquote");
    line?.scrollIntoView({ block: "center", behavior: "auto" });
    // A long line of code: across too, to the words.
    const box = now?.getBoundingClientRect();
    const view = root.getBoundingClientRect();
    if (box && box.width && (box.right > view.right - 24 || box.left < view.left + 56)) root.scrollLeft += box.left - view.left - view.width / 3;
    return clear;
  }, [find?.q, find?.at, text0, source]);

  useEdges(bodyEl, [text0, source, fill, got.state]);

  // On a phone the sheet's head pulls down to close it, as the picture viewer swipes down.
  const pull = useRef<{ y: number; t: number } | null>(null);
  const onDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    pull.current = { y: e.clientY, t: Date.now() };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => pull.current && setDrag(Math.max(0, e.clientY - pull.current.y));
  const onUp = () => {
    const p = pull.current;
    pull.current = null;
    if (!p) return;
    const fast = Date.now() - p.t < 250 && drag > 40;
    if (drag > 120 || fast) return close();
    setDrag(0);
  };

  const text = text0;
  const lines = text != null ? text.split("\n").length : 0;
  const canToggle = (kind === "markdown" || kind === "table" || kind === "page") && text != null;
  // A page whose parts load from elsewhere (a CDN's script, a picture on the web): said once, quietly.
  const reachesOut = kind === "page" && !source && text != null && pageReachesOut(text);
  const copy = async () => {
    try {
      const all = got.state === "ready" && got.cut ? await (await mediaFetch(m)).text() : text ?? "";
      await navigator.clipboard.writeText(all);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      A.toast(t("media.copy.failed.text"));
    }
  };
  const from = m.from?.taskId;
  const task = from ? A.S.tasks.get(from) : undefined;
  const taskTitle = task ? title(task).trim() : "";
  // D291: kind, size, lines, pages: each its own small element.
  const meta = [kindWord(m), sizeWords(m.bytes), lines && kind !== "table" ? t("file.lines", lines) : "", pages ? t(pages === 1 ? "file.pages.one" : "file.pages", pages) : "", typeof inside === "object" ? t(inside.n === 1 ? "file.files.one" : "file.files", inside.n) : ""];
  const body =
    kind === "page" && !source ? (
      <PageBody m={m} name={name} onDrawn={() => setDrawnFor(m.id)} />
    ) : got.state === "loading" ? (
      <p class="fv-note quiet">{t("file.loading")}</p>
    ) : got.state === "failed" ? (
      <div class="fv-note">
        <p>{t("file.failed")}</p>
        <button type="button" class="btn secondary sm" onClick={() => setAgain((n) => n + 1)}>
          <span class="lbl">{t("media.retry")}</span>
        </button>
      </div>
    ) : typeof inside === "object" ? (
      <ArchiveBody l={inside} />
    ) : kind === "none" && !inside ? (
      <p class="fv-note quiet">{t("file.loading")}</p>
    ) : kind === "none" || (kind === "pdf" && pdfFailed) ? (
      <NoneBody m={m} said={kind === "pdf" ? t("file.pdfFailed") : undefined} />
    ) : kind === "pdf" ? (
      <PdfBody m={asPdf ?? m} onPages={setPages} onFail={() => setPdfFailed(true)} />
    ) : kind === "video" ? (
      <Player m={m} name={name} pull={{ down: onDown, move: onMove, up: onUp }} />
    ) : kind === "audio" ? (
      <Player m={m} name={name} sound pull={{ down: onDown, move: onMove, up: onUp }} />
    ) : kind === "picture" ? (
      <div class="fv-media">
        <img src={got.pic} alt={name} draggable={false} />
      </div>
    ) : source || kind === "text" ? (
      <TextBody text={text ?? ""} name={kind === "table" ? "x.csv" : name} />
    ) : kind === "table" ? (
      <TableBody text={text ?? ""} name={name} />
    ) : (
      <Doc text={text ?? ""} />
    );
  return (
    <div class={`fileview${closing ? " closing" : ""}`} role="dialog" aria-modal="true" aria-label={name}>
      <div class="scrim" onClick={close} style={{ opacity: Math.max(0, 1 - drag / 400) }} />
      <article class={`fv-sheet fv-k-${kind}${source ? " fv-src" : ""}${fill ? " fill" : ""}`} ref={sheet} style={drag ? { transform: `translateY(${drag}px)`, transition: "none" } : undefined}>
        <header class="fv-head" onPointerDown={onDown as any} onPointerMove={onMove as any} onPointerUp={onUp} onPointerCancel={onUp}>
          <span class="fv-grab" aria-hidden="true" />
          <FileBadge m={m} size={24} />
          <div class="fv-title" onDblClick={toggleFill}>
            <span class="nm" title={name}>
              {name}
            </span>
            <Facts class="meta" items={meta} />
          </div>
          {findable && (
            <button type="button" class="btn text icon fv-lens" aria-label={t("file.find")} aria-pressed={!!find} title={t("file.find.key", /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘F" : "Ctrl+F")} onClick={() => (find ? setFind(null) : openFind())}>
              <Lens />
            </button>
          )}
          {canToggle && (
            <button type="button" class="btn text sm fv-toggle" aria-pressed={source} onClick={() => setSource((s) => !s)}>
              <span class="lbl">{source ? t("file.formatted") : t("file.source")}</span>
            </button>
          )}
          {/* D1179: a video has its own full screen; two of one mark would be one too many. */}
          {kind !== "none" && kind !== "video" && (
            <IconBtn cls="fv-fill" label={t(fill ? "file.unfill" : "file.fill")} tip={t(fill ? "file.unfill.key" : "file.fill.key", /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘Return" : "Ctrl+Enter")} pressed={fill} onClick={toggleFill}>
              <FillMark on={fill} />
            </IconBtn>
          )}
          <button type="button" class="btn text icon fv-x" aria-label={t("media.close")} onClick={close}>
            <Cross />
          </button>
        </header>
        {find && (
          <div class="fv-find" role="search">
            <input
              ref={findBox}
              autoFocus
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              spellcheck={false}
              placeholder={t("file.find.placeholder")}
              aria-label={t("file.find")}
              value={find.q}
              onInput={(e) => setFind({ q: (e.currentTarget as HTMLInputElement).value, at: 0 })}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault(), step(e.shiftKey ? -1 : 1);
              }}
            />
            <span class={`fv-count${find.q && !hits ? " none" : ""}`} aria-live="polite">
              {find.q ? (hits ? t("file.find.count", Math.min(find.at, hits - 1) + 1, hits) : t("file.find.none")) : ""}
            </span>
            <button type="button" class="btn text icon sm" aria-label={t("file.find.prev")} disabled={!hits} onClick={() => step(-1)}>
              <Chevron up />
            </button>
            <button type="button" class="btn text icon sm" aria-label={t("file.find.next")} disabled={!hits} onClick={() => step(1)}>
              <Chevron />
            </button>
          </div>
        )}
        <div class="fv-body" ref={bodyEl}>
          {body}
          {got.state === "ready" && got.cut && <p class="fv-cut">{t("file.cut", sizeWords(FILE_VIEW_BYTES))}</p>}
        </div>
        {/* D572: why it wasn't kept in Nowledge Mem, its own line above the bar (mem-keep.tsx). */}
        <MemKeepTrouble m={m} />
        {reachesOut && <p class="fv-out">{t("file.page.outside")}</p>}
        <footer class="fv-bar">
          {from && (
            <button type="button" class="from" onClick={() => ((A.fileView = undefined), A.go({ name: "task", id: from }))}>
              {t("media.from", taskTitle || t("media.task"))}
            </button>
          )}
          <span class="grow" />
          {/* D572: the actions as one group: on a phone their own row, never split across two. */}
          <span class="fv-acts">
            {text != null && (
              <button type="button" class="btn text" onClick={() => void copy()}>
                <span class="lbl">{copied ? t("media.copied") : t("media.copy")}</span>
              </button>
            )}
            {asPdf && (
              <button type="button" class="btn text" onClick={() => void saveCopy(asPdf)}>
                <span class="lbl">{t("file.savePdf")}</span>
              </button>
            )}
            {(kind !== "none" || typeof inside === "object") && !(kind === "pdf" && pdfFailed && !asPdf) && (
              <button type="button" class="btn secondary" onClick={() => void saveCopy(m)}>
                <span class="lbl">{t("file.save")}</span>
              </button>
            )}
            {/* D566, D572: keep it in the person's Nowledge Mem (mem-keep.tsx), last in the row. */}
            <MemKeepAction m={m} />
          </span>
        </footer>
      </article>
    </div>
  );
}

function Doc({ text }: { text: string }) {
  const html = useMemo(() => markdownDoc(text), [text]);
  return <MarkdownHtml class="fv-doc" html={html} />;
}
