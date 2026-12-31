// D206: pictures in the conversation and in a task (design/media.md).
//
// Sending: a picture is made ready on the phone itself (scaled to 2048 px on its long edge,
// re-encoded so nothing of its EXIF, the location included, leaves the phone; HEIC turns into
// JPEG on the way), with a 720 px tile rendition and a ~16 px preview, then uploaded the moment
// it is picked, so Send is instant. Words are never lost: a message whose picture didn't go up
// waits with its words and the picture, and Retry sends both.
//
// Showing: one picture at its own shape, 2–4 in a grid, 5–9 in rows, more as "+n" (gridLayout,
// the same on the Mac); space kept from the known size, a blurred preview clearing into the
// picture. The viewer grows out of the tile, pinches and double-taps to zoom, swipes through every
// picture of the conversation (or the task) with the next one peeking in, and down to close.
//
// D286: nothing blinks or jumps. A picture sent from this device shows its own copy in the bubble
// (never loading a second time), the pictures fly from the tray into their bubble, the ring fills,
// ticks and lets go with a small settle, and every motion is on the motion tokens and still under
// reduced motion.
import { gridLayout, isImage, isImageType, type MediaRef } from "@ducter/protocol";
import { mediaFetch, mediaUrl, refreshKeys } from "./media-fresh.ts";
import type { JSX } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { A } from "./app.ts";
import { spoken } from "./format.ts";
import { title } from "./store.ts";
import { actualScaleOf, levelNext, navigatorEye, nextRotation, rotatedSize, showNavigator, clickZoom, pullLetsGo, stageClick, stagePress, viewerCommand, viewerKey, viewerLevel, zoomLimit, picturesIn } from "./media-keys.ts";
import { decode, draw, flights, localOf, type Pic, type ViewCtx } from "./media-up.ts";
import { aliasGlimpse, FileBadge, FileCard, fileGroups, FileSet } from "./filecard.tsx";
import { MemKeep } from "./mem-keep.tsx";
import { Btn, IconBtn } from "./controls.tsx";

export { picturesIn, viewerKey };
export { FileCard };
export { prepare, upload, type Pic, type Prepared, type ViewCtx, type ViewerState } from "./media-up.ts";

const t = (key: string, ...args: unknown[]) => A.L.t(key, ...args);

export const url = (path: string) => new URL(path, A.base).href;

const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A motion token in milliseconds (`--t-med` → 320). */
function ms(token: string, fallback: number): number {
  if (typeof getComputedStyle === "undefined") return fallback;
  const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(token));
  return Number.isFinite(v) ? v : fallback;
}
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)"; // --ease
const SETTLE = "cubic-bezier(0.34, 1.3, 0.64, 1)"; // --spring, softened: a landing, not a bounce

/** Pictures already drawn once on this device: shown again (a re-render, the sent message
 *  replacing its pending one), they are simply there, never fading in a second time. */
const drawn = new Set<string>();

// ---------- the progress ring ----------

/** A thin ring while a picture goes up; once it lands, it closes, ticks and lets go (D286). */
function Ring({ f, done }: { f: number; done?: boolean }) {
  const r = 15;
  const c = 2 * Math.PI * r;
  return (
    <svg class={`ring${done ? " done" : ""}`} viewBox="0 0 36 36" width="36" height="36" aria-hidden="true">
      <circle class="track" cx="18" cy="18" r={r} />
      <circle class="arc" cx="18" cy="18" r={r} style={{ strokeDasharray: `${c}`, strokeDashoffset: `${done ? 0 : c * (1 - Math.max(0.08, f))}` }} />
      {done && <path class="tick" d="M12.2 18.4l3.9 3.9 7.7-8" pathLength={1} />}
    </svg>
  );
}

/** The drawn mark of something that didn't go: a circling arrow (D286). */
function RetryMark() {
  return (
    <svg class="retry-mark" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M18.6 9.2A7 7 0 1 0 19 14" />
      <path d="M19.2 4.6v4.8h-4.8" />
    </svg>
  );
}

/** True for a moment after a picture going up lands: the ring ticks, the tile settles. */
function useLanded(p: Pic | undefined): boolean {
  const was = useRef(p?.state);
  const [landed, setLanded] = useState(false);
  useEffect(() => {
    const before = was.current;
    was.current = p?.state;
    if (p?.state === "done" && (before === "uploading" || before === "preparing")) {
      setLanded(true);
      const id = setTimeout(() => setLanded(false), reduced() ? 400 : 900);
      return () => clearTimeout(id);
    }
  }, [p?.state]);
  return landed;
}

// ---------- tiles ----------

/** What a tile shows: a picture the home holds, or one still on its way up. */
export type Shown = { ref: MediaRef; pic?: undefined } | { pic: Pic; ref?: undefined };

const sizeOf = (s: Shown) => (s.ref ? { w: s.ref.w, h: s.ref.h } : { w: s.pic!.w, h: s.pic!.h });

/** The picture a tile draws: this device's own copy when it sent it, else the home's tile rendition. */
function tileSrc(s: Shown, alone: boolean): string {
  if (s.pic) return s.pic.local;
  const r = s.ref!;
  return localOf.get(r.id) ?? mediaUrl(alone ? r : (r.thumb ?? r));
}

function Tile({ s, style, more, onOpen, alone, corner }: { s: Shown; style: JSX.CSSProperties; more?: number; onOpen?: (el: HTMLElement) => void; alone: boolean; corner: string }) {
  const src = tileSrc(s, alone);
  const [loaded, setLoaded] = useState(() => drawn.has(src));
  const preview = s.ref?.preview ?? s.pic?.prepared?.preview;
  const p = s.pic;
  const busy = p && (p.state === "preparing" || p.state === "uploading");
  const landed = useLanded(p);
  const id = s.ref?.id ?? p?.ref?.id ?? p?.key;
  const shown = () => (drawn.add(src), setLoaded(true));
  return (
    <button
      type="button"
      class={`tile${corner}${loaded ? " in" : ""}${p?.state === "failed" ? " failed" : ""}${landed ? " settle" : ""}`}
      style={style}
      data-media={id}
      aria-label={more ? t("media.more", more) : (s.ref?.name ?? t("media.image"))}
      onClick={(e) => onOpen?.(e.currentTarget.querySelector("img") ?? e.currentTarget)}
    >
      {preview && <span class="ph" style={{ backgroundImage: `url("${preview}")` }} aria-hidden="true" />}
      <img
        src={src}
        alt=""
        decoding="async"
        loading="lazy"
        draggable={false}
        onLoad={shown}
        onError={() => s.ref && void refreshKeys([s.ref.id, ...(s.ref.thumb ? [s.ref.thumb.id] : [])])}
        ref={(el) => {
          if (el?.complete && el.naturalWidth && !loaded) shown();
        }}
      />
      {(busy || landed) && <Ring f={p!.state === "preparing" ? 0 : p!.progress} done={landed} />}
      {p?.state === "failed" && (
        <span class="failed-mark" aria-hidden="true">
          <RetryMark />
        </span>
      )}
      {more ? <span class="more">+{more}</span> : null}
    </button>
  );
}

/** Which of the box's corners a tile holds (they take the box's round; inner ones stay soft). */
function cornerOf(tl: { x: number; y: number; w: number; h: number }, aspect: number): string {
  const e = 1e-6;
  const l = tl.x < e;
  const r = tl.x + tl.w > 1 - e;
  const top = tl.y < e;
  const b = tl.y + tl.h > aspect - e;
  return `${top && l ? " c-tl" : ""}${top && r ? " c-tr" : ""}${b && l ? " c-bl" : ""}${b && r ? " c-br" : ""}`;
}

/**
 * A message's pictures (D206, D286): one at its own shape, 2–4 in a grid, 5–9 in rows, more as
 * "+n" on the last. The box is sized from the pictures' known sizes before any byte loads; sent
 * from the tray, it flies from where the pictures sat into its place.
 */
export function Pictures({ items, side, onOpen }: { items: Shown[]; side: "user" | "partner" | "task"; onOpen?: (s: Shown, el: HTMLElement) => void }) {
  const box = useRef<HTMLDivElement>(null);
  // D286: the tray's pictures gather into the bubble (one shared element: the box, from the
  // rect the tray tiles took together).
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || reduced()) return;
    const rs = items.flatMap((s) => (s.pic && flights.has(s.pic.key) ? [flights.get(s.pic.key)!] : []));
    if (!rs.length) return;
    for (const s of items) if (s.pic) flights.delete(s.pic.key);
    const from = { l: Math.min(...rs.map((r) => r.left)), t: Math.min(...rs.map((r) => r.top)), r: Math.max(...rs.map((r) => r.right)), b: Math.max(...rs.map((r) => r.bottom)) };
    const to = el.getBoundingClientRect();
    if (!to.width) return;
    const sx = (from.r - from.l) / to.width;
    const sy = (from.b - from.t) / to.height;
    el.animate(
      [
        { transformOrigin: "0 0", transform: `translate(${from.l - to.left}px, ${from.t - to.top}px) scale(${sx}, ${sy})`, opacity: 0.85 },
        { transformOrigin: "0 0", transform: "none", opacity: 1 },
      ],
      { duration: ms("--t-med", 320) + 100, easing: SETTLE },
    );
  }, []);
  if (!items.length) return null;
  const g = gridLayout(items.map(sizeOf));
  const pct = (n: number) => `${n * 100}%`;
  // A single picture fits both the width and the height the bubble allows.
  const style: JSX.CSSProperties = g.single ? { width: `min(var(--pics-w), calc(var(--pics-h) / ${g.aspect.toFixed(4)}))`, aspectRatio: `${(1 / g.aspect).toFixed(4)}` } : { aspectRatio: `${(1 / g.aspect).toFixed(4)}` };
  return (
    <div ref={box} class={`pics on-${side}${g.single ? " one" : ` n${Math.min(items.length, 9)}`}`} style={style}>
      {g.tiles.map((tl) => (
        <Tile
          key={items[tl.i]!.ref?.id ?? items[tl.i]!.pic!.key}
          s={items[tl.i]!}
          alone={g.single}
          more={tl.more}
          corner={g.single ? "" : cornerOf(tl, g.aspect)}
          onOpen={onOpen && ((el) => onOpen(items[tl.i]!, el))}
          style={{ left: pct(tl.x), top: pct(tl.y / g.aspect), width: pct(tl.w), height: pct(tl.h / g.aspect) }}
        />
      ))}
    </div>
  );
}

/** D1292 (2): a long question's pictures, small in one row while it is said short; each opens in the viewer. */
export function SmallPictures({ media, all, ctx, most = 3 }: { media: MediaRef[]; all: MediaRef[]; ctx: ViewCtx; most?: number }) {
  const show = media.slice(0, most);
  return (
    <span class="pics-small">
      {show.map((ref, i) => (
        <Tile key={ref.id} s={{ ref }} alone={false} corner="" style={{}} more={i === show.length - 1 && media.length > show.length ? media.length - show.length : undefined} onOpen={(el) => openViewer(ctx, ref, el, all)} />
      ))}
    </span>
  );
}

/** D259: a file of a message still on its way: the same card, a calm bar where Open will be; once up, the card itself. */
function SendingFile({ p }: { p: Pic }) {
  const flight = useRef(flights.get(p.key));
  flights.delete(p.key);
  if (p.ref) {
    aliasGlimpse(p.key, p.ref.id);
    return <FileCard m={p.ref} />;
  }
  return <FileCard pic={p} {...(flight.current ? { flight: flight.current } : {})} />;
}

/** Pictures as tiles, files as cards: everything a message or a report carries. */
export function MediaBlock({ media, pics, side, ctx }: { media?: MediaRef[]; pics?: Pic[]; side: "user" | "partner" | "task"; ctx: ViewCtx }) {
  const shown: Shown[] = [...(media ?? []).filter(isImage).map((ref) => ({ ref })), ...(pics ?? []).filter((p) => p.kind !== "file").map((pic) => ({ pic }))];
  const files = (media ?? []).filter((m) => !isImage(m));
  const sending = (pics ?? []).filter((p) => p.kind === "file");
  if (!shown.length && !files.length && !sending.length) return null;
  return (
    <div class={`media on-${side}`}>
      <Pictures items={shown} side={side} onOpen={(s, el) => s.ref && openViewer(ctx, s.ref, el, media)} />
      {fileGroups(files).map((set) => {
        const m = set[0]!;
        const card = set.length > 1 ? <FileSet files={set} /> : <FileCard m={m} />;
        return side === "user" ? (
          <div class="fc-keep" key={m.id}>
            {card}
          </div>
        ) : (
          // D566: what Ducter made can be kept in Nowledge Mem: one quiet line under its card.
          <div class="fc-keep" key={m.id}>
            {card}
            <MemKeep m={m} />
            {/* The set's others are kept from the viewer; one that waits or failed says so here too. */}
            {set.slice(1).map((x) => <MemKeep key={x.id} m={x} news />)}
          </div>
        );
      })}
      {sending.map((p) => (
        <SendingFile key={p.key} p={p} />
      ))}
    </div>
  );
}

// ---------- the tray over the composer ----------

/** One picture or file waiting over the composer: it pops in, goes up under a calm ring (a file:
 *  a bar along its foot), ticks when it lands, and shrinks away when removed. */
function Chosen({ where, p }: { where: string; p: Pic }) {
  const [leaving, setLeaving] = useState(false);
  const landed = useLanded(p);
  const busy = p.state === "preparing" || p.state === "uploading";
  const doc = p.kind === "file";
  const remove = () => {
    if (leaving) return;
    if (reduced()) return A.removePic(where, p.key);
    setLeaving(true);
    setTimeout(() => A.removePic(where, p.key), ms("--t-fast", 120) + 60);
  };
  return (
    <div
      class={`chosen${doc ? " doc" : ""}${p.state === "failed" ? " failed" : ""}${leaving ? " leaving" : ""}${landed ? " landed" : ""}`}
      role="listitem"
      data-key={p.key}
      title={doc ? p.name : undefined}
    >
      {doc ? (
        <span class="doc-face" aria-label={p.name}>
          <FileBadge m={{ type: p.file.type || "application/octet-stream", name: p.name }} size={22} />
          <span class="doc-name">{p.name}</span>
        </span>
      ) : (
        <img src={p.local} alt="" draggable={false} />
      )}
      {!doc && (busy || landed) && <Ring f={p.state === "preparing" ? 0 : p.progress} done={landed} />}
      {doc && busy && (
        <span class="doc-bar" aria-hidden="true">
          <i style={{ transform: `scaleX(${Math.max(0.04, p.progress)})` }} />
        </span>
      )}
      {p.state === "failed" && (
        <button type="button" class="retry" onClick={() => A.retryPic(where, p.key)} aria-label={t("media.retry")}>
          <RetryMark />
          <span>{t("media.retry")}</span>
        </button>
      )}
      <button type="button" class="x" aria-label={t("media.remove")} onClick={remove}>
        <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
          <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
      </button>
    </div>
  );
}

export function Tray({ where }: { where: string }) {
  const pics = A.picks.get(where) ?? [];
  if (!pics.length) return null;
  return (
    <div class="tray-pics" role="list">
      {pics.map((p) => (
        <Chosen key={p.key} where={where} p={p} />
      ))}
    </div>
  );
}


/** The attach mark (D273): a paperclip of three legs, tilted, at the composer's 1.8 stroke. It
 *  reads "attach" for any file; the picture mark stays where it means a picture. */
export function AttachMark({ size = 22 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path transform="rotate(40 12 12)" d="M8.4 17.6V7.4a3.6 3.6 0 0 1 7.2 0v10.4a1.8 1.8 0 0 1-3.6 0V9.4" />
    </svg>
  );
}

/** The composer's 添加文件或图片 / Add files or pictures button (D273: the attach mark): the
 *  phone's own sheet (library, camera, files), any kind of file (D259). */
export function AddPictures({ where }: { where: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" class="btn text icon add-pic" aria-label={t("media.add")} title={t("media.add")} onClick={() => input.current?.click()}>
        <AttachMark />
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const el = e.currentTarget;
          if (el.files?.length) A.addFiles(where, [...el.files]);
          el.value = "";
        }}
      />
    </>
  );
}

/** Paste and drop onto an area add pictures to `where` (the conversation, a task, the New task card). */
export function useDropPaste(ref: { current: HTMLElement | null }, where: string) {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let depth = 0;
    const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes("Files");
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      setOver(true);
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      if (--depth <= 0) (depth = 0), setOver(false);
    };
    const overFn = (e: DragEvent) => hasFiles(e) && (e.preventDefault(), (e.dataTransfer!.dropEffect = "copy"));
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setOver(false);
      A.addFiles(where, [...(e.dataTransfer?.files ?? [])]);
    };
    const paste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (!files.length) return;
      e.preventDefault();
      A.addFiles(where, files);
    };
    el.addEventListener("dragenter", enter);
    el.addEventListener("dragleave", leave);
    el.addEventListener("dragover", overFn);
    el.addEventListener("drop", drop);
    el.addEventListener("paste", paste);
    return () => {
      el.removeEventListener("dragenter", enter);
      el.removeEventListener("dragleave", leave);
      el.removeEventListener("dragover", overFn);
      el.removeEventListener("drop", drop);
      el.removeEventListener("paste", paste);
    };
  }, [where]);
  return over;
}


export function DropHint({ on }: { on: boolean }) {
  return on ? (
    <div class="drop-hint" aria-hidden="true">
      <span class="dh-in">
        <AttachMark size={30} />
        <span>{t("media.drop")}</span>
      </span>
    </div>
  ) : null;
}

// ---------- the viewer ----------

function picturesOf(ctx: ViewCtx): MediaRef[] {
  const out: MediaRef[] = [];
  const seen = new Set<string>();
  const add = (ms?: MediaRef[]) => {
    for (const m of ms ?? []) if (isImage(m) && !seen.has(m.id)) seen.add(m.id), out.push(m);
  };
  if (ctx.kind === "conv") for (const e of A.S.channel) add(e.user?.media ?? e.ai?.media ?? e.decision?.media);
  else {
    const task = A.S.tasks.get(ctx.taskId);
    for (const ev of task?.events ?? []) add((ev.body as { media?: MediaRef[] }).media);
    // D640 (#254): a question's own files are on its card, so the viewer steps through them.
    for (const d of A.S.decisions.values()) if (d.taskId === ctx.taskId) add(d.media);
  }
  return out;
}

/** Opens the viewer on m among the pictures of its place. `own` is what it was shown with. */
export function openViewer(ctx: ViewCtx, m: MediaRef, el?: HTMLElement, own: MediaRef[] = [m]) {
  let items = picturesOf(ctx);
  // D1243: this device may hold only the latest part of a history: what m was shown with then stands first.
  if (!items.some((x) => x.id === m.id)) {
    const ids = new Set(own.map((x) => x.id));
    items = [...own.filter(isImage), ...items.filter((x) => !ids.has(x.id))];
  }
  A.viewer = { items, index: Math.max(0, items.findIndex((x) => x.id === m.id)), ctx, ...(el ? { from: el.getBoundingClientRect() } : {}) };
  A.changed();
}

/** The size of a picture that came without one (a file a link named), once it is drawn. */
const measured = new Map<string, { w: number; h: number }>();
const sizeKnown = (m: MediaRef) => (m.w && m.h ? { w: m.w, h: m.h } : measured.get(m.id));

/** The rect a picture of w × h takes when it fits the stage. */
function fitRect(w: number, h: number, stage: DOMRect): { x: number; y: number; w: number; h: number } {
  const s = Math.min(stage.width / Math.max(1, w), stage.height / Math.max(1, h), 1.6);
  const fw = w * s;
  const fh = h * s;
  return { x: stage.left + (stage.width - fw) / 2, y: stage.top + (stage.height - fh) / 2, w: fw, h: fh };
}

/**
 * The pose that lays a fitted picture exactly over a tile (D286): moved and scaled to cover it, and
 * clipped to the tile's own crop with the tile's round corners, so opening and closing are one
 * continuous picture, never a square swapped for a cropped one.
 */
function tilePose(tile: DOMRect, f: { x: number; y: number; w: number; h: number }, radius: number): { transform: string; clipPath: string } {
  const s = Math.max(tile.width / f.w, tile.height / f.h);
  const ix = Math.max(0, (1 - tile.width / (f.w * s)) / 2) * 100;
  const iy = Math.max(0, (1 - tile.height / (f.h * s)) / 2) * 100;
  const dx = tile.left + tile.width / 2 - (f.x + f.w / 2);
  const dy = tile.top + tile.height / 2 - (f.y + f.h / 2);
  return { transform: `translate(${dx}px, ${dy}px) scale(${s})`, clipPath: `inset(${iy}% ${ix}% round ${radius / s}px)` };
}

function taskTitle(id: string): string {
  const task = A.S.tasks.get(id);
  return task ? title(task).trim() : "";
}

/** The space between one picture and the next in the strip. */
const SLIDE_GAP = 24;

/** A picture of the strip: the full one over its tile rendition (or the preview) while it comes. */
function Slide({ m, stage, k, current, imgRef, z, pull, still, rot, onSize }: { onSize: () => void; m: MediaRef; stage?: DOMRect; k: number; current: boolean; imgRef?: { current: HTMLImageElement | null }; z: { s: number; x: number; y: number }; pull: number; still: boolean; rot: number }) {
  const size = sizeKnown(m);
  const f = stage && size ? fitRect(size.w, size.h, stage) : undefined;
  const under = localOf.get(m.id) ?? (m.thumb ? mediaUrl(m.thumb) : undefined);
  const bg = [under && `url("${under}")`, m.preview && `url("${m.preview}")`].filter(Boolean).join(", ");
  const W = stage?.width ?? innerWidth;
  return (
    <div class="v-slide" style={{ transform: `translateX(${k * (W + SLIDE_GAP)}px)` }} aria-hidden={!current}>
      <img
        key={m.id}
        ref={imgRef}
        src={mediaUrl(m)}
        onError={() => void refreshKeys([m.id])}
        alt={m.name ?? t("media.image")}
        draggable={false}
        decoding="async"
        onLoad={(e) => {
          const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
          if (!size && w && h) measured.set(m.id, { w, h }), onSize();
        }}
        style={{
          ...(f ? { width: `${f.w}px`, height: `${f.h}px` } : { maxWidth: "100%", maxHeight: "100%" }),
          ...(bg ? { backgroundImage: bg } : {}),
          ...(current ? { transform: `translate(${z.x}px, ${z.y + pull}px) rotate(${rot}deg) scale(${z.s * (pull > 0 ? Math.max(0.72, 1 - pull / 900) : 1)})` } : {}),
          transition: still ? "none" : undefined,
        }}
      />
    </div>
  );
}

/** D842: the tools' drawn marks, on the 20-point grid. */
const MinusMark = () => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
    <path d="M5 10h10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
  </svg>
);
const PlusMark = () => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
    <path d="M10 5v10M5 10h10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
  </svg>
);
const RotateMark = () => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path d="M15.6 8.2A6 6 0 1 0 16 12" />
    <path d="M16.2 4.4v4.2H12" />
  </svg>
);

/** The viewer's top bar: Close, then the count (D206; the pose viewer's too, D867). */
export function ViewerTop({ dim, index, count, close }: { dim: number; index: number; count: number; close: () => void }) {
  return (
    <div class="v-top" style={{ opacity: dim }}>
      <button type="button" class="btn text icon" aria-label={t("media.close")} onClick={close}>
        <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
          <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
      </button>
      {count > 1 && <span class="count">{t("media.count", index + 1, count)}</span>}
    </div>
  );
}

/** ←/→ on a wide screen: clay pebbles at the sides, gone at an end (D286; the pose viewer's too). */
export function ViewerSteps({ dim, index, count, slide }: { dim: number; index: number; count: number; slide: (d: number) => void }) {
  if (count < 2) return null;
  return (
    <>
      <button type="button" class="v-step prev" style={{ opacity: dim }} aria-label={t("media.prev")} disabled={index === 0} onClick={() => slide(-1)}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path d="M14.5 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <button type="button" class="v-step next" style={{ opacity: dim }} aria-label={t("media.next")} disabled={index === count - 1} onClick={() => slide(1)}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path d="M9.5 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    </>
  );
}

export { reduced as motionReduced, ms as motionMs, EASE as motionEase, SLIDE_GAP };

export function Viewer() {
  const v = A.viewer;
  const stage = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const [z, putZ] = useState({ s: 1, x: 0, y: 0 });
  // The strip's sideways pull (a swipe, or the slide to the next) and the pull down to close.
  const [drag, putDrag] = useState({ x: 0, y: 0 });
  // Both as they are now: fingers come faster than the frames they are drawn in.
  const zNow = useRef(z);
  const dragNow = useRef(drag);
  const setZ = (n: typeof z) => putZ((zNow.current = n));
  const setDrag = (n: typeof drag) => putDrag((dragNow.current = n));
  const [anim, setAnim] = useState(false);
  const [closing, setClosing] = useState(false);
  const [copied, setCopied] = useState(false);
  // D842: the tools, the quarter turn, and the toolbar's calm.
  const [rot, setRot] = useState(0);
  const [tools, setTools] = useState(true);
  const [chrome, setChrome] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [, setTick] = useState(0);
  const index = v?.index ?? 0;
  const m = v?.items[index];
  const sliding = useRef<{ timer: number; to: number } | undefined>(undefined);
  const inertia = useRef(0);
  const fadeTimer = useRef<number | undefined>(undefined);
  const overTools = useRef(false);
  const tapTimer = useRef<number | undefined>(undefined);
  // Where the last press on the stage went down: on the bare stage beside the picture, and how far it moved.
  const bare = useRef({ on: false, moved: 0 });

  /** D842: with a pointer the tools show on open and on movement, and fade after about 2 s idle;
   *  on touch a tap on the picture shows or hides the tools and the foot bar together. */
  const fine = () => typeof matchMedia !== "undefined" && matchMedia("(hover: hover) and (pointer: fine)").matches;
  const showTools = (linger = 2100) => {
    if (!fine()) return;
    setTools(true);
    clearTimeout(fadeTimer.current);
    fadeTimer.current = window.setTimeout(() => {
      if (!overTools.current) setTools(false);
    }, linger);
  };
  const holdTools = (on: boolean) => {
    overTools.current = on;
    if (on) clearTimeout(fadeTimer.current);
    else showTools();
  };

  const stageRect = () => stage.current?.getBoundingClientRect();
  const close = () => {
    if (!v || closing) return;
    cancelAnimationFrame(inertia.current);
    const done = () => {
      // Every tile shows again, whatever was held empty for a flight.
      document.querySelectorAll<HTMLElement>("[data-media] img").forEach((i) => i.style.visibility && (i.style.visibility = ""));
      A.viewer = undefined;
      setClosing(false);
      setZ({ s: 1, x: 0, y: 0 });
      setDrag({ x: 0, y: 0 });
      setRot(0);
      A.changed();
    };
    const el = img.current;
    const tile = m && document.querySelector<HTMLElement>(`.scroll [data-media="${m.id}"], .turns [data-media="${m.id}"], .work [data-media="${m.id}"]`);
    const to = tile?.getBoundingClientRect();
    const st = stageRect();
    setClosing(true);
    if (!el || reduced() || !to || !st || to.bottom < 0 || to.top > innerHeight || !m) return void setTimeout(done, reduced() ? 0 : ms("--t-fast", 120) + 60);
    // Back into its tile: the picture as it is now (zoomed, pulled) to the tile's crop.
    const f = fitRect(sizeKnown(m)?.w ?? 1, sizeKnown(m)?.h ?? 1, st);
    const now = getComputedStyle(el).transform;
    const pose = tilePose(to, f, 18);
    // The tile waits empty while its picture comes home (one picture, never two).
    const back = tile!.querySelector<HTMLElement>("img");
    if (back) back.style.visibility = "hidden";
    el.animate([{ transform: now === "none" ? "none" : now, clipPath: "inset(0% 0% round 0px)" }, pose], { duration: ms("--t-med", 320) - 60, easing: EASE, fill: "forwards" }).onfinish = () => {
      if (back) back.style.visibility = "";
      done();
    };
  };
  const go = (i: number) => {
    if (!v) return;
    v.index = Math.max(0, Math.min(v.items.length - 1, i));
    v.from = undefined;
    setZ({ s: 1, x: 0, y: 0 });
    setDrag({ x: 0, y: 0 });
    setRot(0);
    A.changed();
  };
  /** D286: slide to the next (d = 1) or the previous picture: the strip moves, then the index. */
  const slide = (d: number) => {
    if (!v) return;
    landed(); // a step while the last one still slides: that one is there, this one goes on
    const to = v.index + d;
    if (to < 0 || to >= v.items.length) {
      // At an end: a small give, and back.
      if (reduced()) return setDrag({ x: 0, y: 0 });
      setAnim(true);
      setDrag({ x: -d * 28, y: 0 });
      setTimeout(() => !start.current && setDrag({ x: 0, y: 0 }), ms("--t-fast", 120) + 30);
      return;
    }
    if (reduced()) return go(to);
    const W = stageRect()?.width ?? innerWidth;
    setAnim(true);
    setDrag({ x: -d * (W + SLIDE_GAP), y: 0 });
    sliding.current = { to, timer: window.setTimeout(landed, ms("--t-med", 320) - 40) };
  };
  /** The strip has come to the picture it slides to (at once, when a finger or a key comes first). */
  const landed = () => {
    const s = sliding.current;
    if (!s) return;
    clearTimeout(s.timer);
    sliding.current = undefined;
    setAnim(false);
    go(s.to);
  };

  // Grows out of the tile it was opened from (a shared element, clipped to the tile's crop and
  // its round corners), unless motion is reduced.
  useLayoutEffect(() => {
    const el = img.current;
    const st = stageRect();
    if (!v?.from || !el || !st || !m || reduced()) return;
    const f = fitRect(m.w ?? v.from.width, m.h ?? v.from.height, st);
    const from = tilePose(v.from, f, 18);
    // The tile it left stays empty while it grows (one picture, never two).
    const left = document.querySelector<HTMLElement>(`.scroll [data-media="${m.id}"] img, .turns [data-media="${m.id}"] img, .work [data-media="${m.id}"] img`);
    if (left) left.style.visibility = "hidden";
    el.animate([from, { transform: "none", clipPath: "inset(0% 0% round 0px)" }], { duration: ms("--t-med", 320), easing: EASE }).onfinish = () => left && (left.style.visibility = "");
    v.from = undefined;
  }, [v?.from, m?.id]);

  // Laid out from the stage's size: once it is known, and again when the window changes.
  useEffect(() => {
    setTick((n) => n + 1);
    const r = () => setTick((n) => n + 1);
    addEventListener("resize", r);
    return () => (removeEventListener("resize", r), cancelAnimationFrame(inertia.current), clearTimeout(sliding.current?.timer), clearTimeout(tapTimer.current), clearTimeout(wheelX.current.back));
  }, []);

  // D842: the tools are there when it opens, and go quiet after a moment.
  useEffect(() => {
    showTools();
    return () => clearTimeout(fadeTimer.current);
  }, []);

  useEffect(() => {
    if (!v) return;
    const k = (e: KeyboardEvent) => {
      const r = viewerCommand(e.key, { index, count: v.items.length, zoomed: z.s > 1.001 });
      if (!r) return;
      e.preventDefault();
      if (r === "close") close();
      else if (r === "zoomIn") zoomStep(1);
      else if (r === "zoomOut") zoomStep(-1);
      else if (r === "fit") fitLevel();
      else if (r === "actual") actualLevel();
      else if (r === "rotate") rotate();
      else if (r === "panLeft") panBy(72, 0);
      else if (r === "panRight") panBy(-72, 0);
      else if (r === "panUp") panBy(0, 72);
      else if (r === "panDown") panBy(0, -72);
      else slide(r.index > index ? 1 : -1);
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  });

  // Pinch, double-tap, swipe sideways, swipe down, pan with a fling: one set of pointers. `start` is where
  // the fingers that are down now began (again when one is added or lifted, so nothing jumps); `press` the
  // whole press, from the first finger to the last.
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef<{ d: number; cx: number; cy: number; s: number; x: number; y: number } | null>(null);
  const press = useRef({ px: 0, py: 0, t: 0, moved: 0, axis: "" as "" | "x" | "y" | "none", pinched: false });
  const vel = useRef({ x: 0, y: 0, t: 0, lx: 0, ly: 0 });
  const lastTap = useRef(0);
  const wheelX = useRef<{ sum: number; t: number; back?: number }>({ sum: 0, t: 0 });
  if (!v || !m) return null;
  const st = stage.current?.getBoundingClientRect();
  const W = st?.width ?? innerWidth;
  const H = st?.height ?? innerHeight;
  const size = sizeKnown(m) ?? { w: 1, h: 1 };
  const fitted = st ? fitRect(size.w, size.h, st) : undefined;
  // D842: actual size is 1 picture pixel to 1 device pixel; a quarter turn swaps the box.
  const dpr = typeof devicePixelRatio !== "undefined" ? devicePixelRatio : 1;
  const pic = rotatedSize(size.w, size.h, rot);
  const bbox = fitted ? (rot === 90 || rot === 270 ? { w: fitted.h, h: fitted.w } : { w: fitted.w, h: fitted.h }) : undefined;
  const actual = bbox ? actualScaleOf(pic.w, bbox.w, dpr) : 1;
  const maxZoom = zoomLimit(actual);
  const minZoom = Math.min(1, actual);
  const zoomed = z.s > 1.001;
  const level = viewerLevel(z.s, actual);
  const navShown = showNavigator(z.s, innerWidth);
  const eye = navShown ? navigatorEye(pic, { w: W, h: H }, z.s, z) : undefined;

  /** How far a picture at scale s may pan before its edge leaves the stage's. */
  const bounds = (s: number) => ({ x: Math.max(0, ((bbox?.w ?? W) * s - W) / 2), y: Math.max(0, ((bbox?.h ?? 0) * s - H) / 2) });
  const clamp = (o: { s: number; x: number; y: number }) => {
    const b = bounds(o.s);
    return { s: o.s, x: Math.max(-b.x, Math.min(b.x, o.x)), y: Math.max(-b.y, Math.min(b.y, o.y)) };
  };
  /** Past the edge, a pan gives way like a rubber band. */
  const give = (v0: number, b: number) => (v0 > b ? b + (v0 - b) * 0.35 : v0 < -b ? -b + (v0 + b) * 0.35 : v0);
  /** Zoom to s keeping the point (px, py) of the stage under the finger or the pointer. */
  const zoomAt = (o: { s: number; x: number; y: number }, s: number, px: number, py: number) => {
    const target = Math.max(minZoom, Math.min(maxZoom, s));
    const cx = px - ((st?.left ?? 0) + W / 2);
    const cy = py - ((st?.top ?? 0) + H / 2);
    if (target <= minZoom + 0.001) return { s: minZoom, x: 0, y: 0 };
    if (target <= 1.001) return { s: target, x: 0, y: 0 };
    const k = target / o.s;
    return { s: target, x: cx - (cx - o.x) * k, y: cy - (cy - o.y) * k };
  };
  /** D842: a zoom from the buttons or the keys centres on the view's centre and glides. */
  const applyZoom = (s: number, px: number, py: number) => {
    setAnim(true);
    showTools();
    setZ(clamp(zoomAt(z, s, px, py)));
  };
  const zoomCentre = (s: number) => applyZoom(s, (st?.left ?? 0) + W / 2, (st?.top ?? 0) + H / 2);
  const zoomStep = (d: number) => zoomCentre(d > 0 ? z.s * 1.5 : z.s / 1.5);
  const fitLevel = () => {
    setAnim(true);
    showTools();
    setZ({ s: 1, x: 0, y: 0 });
  };
  const actualLevel = () => {
    setAnim(true);
    showTools();
    setZ(clamp({ s: Math.max(minZoom, Math.min(maxZoom, actual)), x: 0, y: 0 }));
  };
  const levelToggle = () => (Math.abs(levelNext(z.s, actual) - 1) < 0.001 ? fitLevel() : actualLevel());
  const rotate = () => {
    setAnim(true);
    showTools();
    setRot(nextRotation(rot));
    setZ({ s: 1, x: 0, y: 0 });
  };
  const panBy = (dx: number, dy: number) => {
    if (!zoomed) return;
    setAnim(true);
    showTools();
    setZ(clamp({ s: z.s, x: z.x + dx, y: z.y + dy }));
  };
  const fling = (vx: number, vy: number) => {
    cancelAnimationFrame(inertia.current);
    let x = vx * 16;
    let y = vy * 16;
    const step = () => {
      x *= 0.92;
      y *= 0.92;
      let stop = Math.abs(x) < 0.4 && Math.abs(y) < 0.4;
      const o = zNow.current;
      const n = clamp({ s: o.s, x: o.x + x, y: o.y + y });
      if (n.x !== o.x + x) x = 0;
      if (n.y !== o.y + y) y = 0;
      setZ(n);
      if (!stop) inertia.current = requestAnimationFrame(step);
    };
    inertia.current = requestAnimationFrame(step);
  };

  // D842: dragging the outline, or clicking the overview, moves there.
  const navDrag = useRef(false);
  const navTo = (e: PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (!r.width || !r.height) return;
    const fx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const fy = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    const bw = (bbox?.w ?? 1) * z.s;
    const bh = (bbox?.h ?? 1) * z.s;
    setZ(clamp({ s: z.s, x: -(fx - 0.5) * bw, y: -(fy - 0.5) * bh }));
  };
  const navDown = (e: PointerEvent) => {
    e.stopPropagation();
    navDrag.current = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    navTo(e);
  };
  const navMove = (e: PointerEvent) => {
    if (!navDrag.current) return;
    e.stopPropagation();
    navTo(e);
  };
  const navUp = (e: PointerEvent) => {
    navDrag.current = false;
    e.stopPropagation();
  };

  /** The fingers down now, from here on. */
  const begin = () => {
    const p = [...pts.current.values()];
    const z0 = zNow.current;
    start.current = {
      cx: p.reduce((a, b) => a + b.x, 0) / p.length,
      cy: p.reduce((a, b) => a + b.y, 0) / p.length,
      d: p.length > 1 ? Math.hypot(p[0]!.x - p[1]!.x, p[0]!.y - p[1]!.y) : 0,
      ...z0,
    };
  };
  const toFit = () => (setAnim(true), setDrag({ x: 0, y: 0 }), setZ({ s: 1, x: 0, y: 0 }));
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    cancelAnimationFrame(inertia.current);
    landed();
    if (e.pointerType !== "touch") showTools();
    setAnim(false);
    if (stagePress(zNow.current.s, e.button) === "pan") setDragging(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (!pts.current.size) {
      const target = e.target as HTMLElement;
      bare.current = { on: target === e.currentTarget || target.classList.contains("v-slide"), moved: 0 };
      press.current = { px: e.clientX, py: e.clientY, t: Date.now(), moved: 0, axis: "", pinched: false };
    }
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    begin();
    vel.current = { x: 0, y: 0, t: performance.now(), lx: e.clientX, ly: e.clientY };
  };
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== "touch") showTools();
    if (!pts.current.has(e.pointerId) || !start.current) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = [...pts.current.values()];
    const s0 = start.current;
    const g = press.current;
    const now = performance.now();
    const dt = now - vel.current.t;
    if (dt >= 4) vel.current = { x: (e.clientX - vel.current.lx) / dt, y: (e.clientY - vel.current.ly) / dt, t: now, lx: e.clientX, ly: e.clientY };
    g.moved = bare.current.moved = Math.max(g.moved, Math.hypot(e.clientX - g.px, e.clientY - g.py));
    if (p.length > 1 && s0.d) {
      // Two fingers hold the picture: it grows, shrinks and moves with them. Under the fit it gives.
      g.pinched = true;
      const mx = (p[0]!.x + p[1]!.x) / 2 - s0.cx;
      const my = (p[0]!.y + p[1]!.y) / 2 - s0.cy;
      const s = (s0.s * Math.hypot(p[0]!.x - p[1]!.x, p[0]!.y - p[1]!.y)) / s0.d;
      setDrag({ x: 0, y: 0 });
      if (s < 1) return setZ({ s: Math.max(0.4, s), x: mx, y: my });
      const at = zoomAt(s0, s, s0.cx, s0.cy);
      return setZ(clamp({ s: at.s, x: at.x + mx, y: at.y + my }));
    }
    const dx = e.clientX - s0.cx;
    const dy = e.clientY - s0.cy;
    const neighbour = (x: number) => (x > 0 ? v.index > 0 : v.index < v.items.length - 1);
    const s = zNow.current.s;
    if (s > 1.01) {
      setDragging(true);
      const b = bounds(s);
      const x = s0.x + dx;
      const y = give(s0.y + dy, b.y);
      const over = x > b.x ? x - b.x : x < -b.x ? x + b.x : 0;
      // On touch, past the picture's own edge the next one comes in, as it does at the fit.
      const on = over && e.pointerType === "touch" && !g.pinched && neighbour(over);
      setDrag({ x: on ? over : 0, y: 0 });
      return setZ({ s, x: on ? x - over : give(x, b.x), y });
    }
    if (g.pinched) return;
    // At fit: sideways pulls the strip (the next picture peeks in; an end gives a little), down closes. A
    // press keeps the way it set out on.
    if (!g.axis && g.moved > 6) g.axis = Math.abs(dx) >= Math.abs(dy) ? "x" : dy > 0 ? "y" : "none";
    if (g.axis === "y") setDrag({ x: 0, y: Math.max(0, dy) });
    else if (g.axis === "x") setDrag({ x: neighbour(dx) ? dx : dx * 0.3, y: 0 });
  };
  const onUp = (e: PointerEvent) => {
    if (!pts.current.delete(e.pointerId)) return;
    if (pts.current.size) return begin(); // one finger lifted: the others go on from here
    setDragging(false);
    start.current = null;
    const g = press.current;
    const at = { index: v.index, count: v.items.length };
    const o = zNow.current;
    const pulled = dragNow.current;
    // A finger that came to rest before it lifted has no speed left.
    const speed = performance.now() - vel.current.t < 80 ? vel.current : { x: 0, y: 0 };
    if (e.type === "pointercancel") return setAnim(true), setDrag({ x: 0, y: 0 }), setZ(o.s < 1 ? { s: 1, x: 0, y: 0 } : clamp(o));
    if (g.pinched && o.s < 1) return o.s < 0.75 ? close() : toFit();
    if (g.moved < 8 && !g.pinched) {
      if (bare.current.on) return setDrag({ x: 0, y: 0 }); // onClick answers it
      const double = Date.now() - lastTap.current < 300;
      lastTap.current = double ? 0 : Date.now();
      if (e.pointerType === "mouse") {
        // D1243: a click zooms in where it is, as the cursor says, and back; a double click is its first click.
        if (!double) o.s > 1.01 ? toFit() : applyZoom(clickZoom(actual), e.clientX, e.clientY);
        return;
      }
      if (Date.now() - g.t > 250) return;
      if (double) {
        // A double tap zooms in where it was tapped, or back to fit.
        clearTimeout(tapTimer.current);
        return o.s > 1.01 ? toFit() : applyZoom(2.5, e.clientX, e.clientY);
      }
      // D842: on touch a tap on the picture shows or hides the tools and the foot bar together
      // (after the double tap's window, so a second tap still zooms instead).
      tapTimer.current = window.setTimeout(() => (setTools(true), setChrome((c) => !c)), 260);
      return;
    }
    const d = pullLetsGo(pulled.x, speed.x, W, at);
    if (d && (o.s > 1.01 || g.axis === "x")) return slide(d);
    if (o.s > 1.01) {
      // A pan lets go with its speed, and comes back inside the edges.
      const c = clamp(o);
      if (c.x !== o.x || c.y !== o.y || pulled.x) return setAnim(true), setDrag({ x: 0, y: 0 }), setZ(c);
      if (!reduced() && !g.pinched && (speed.x || speed.y)) fling(speed.x, speed.y);
      return;
    }
    if (g.axis === "y" && (pulled.y > 110 || (pulled.y > 30 && speed.y > 0.4))) return close();
    setAnim(true);
    setDrag({ x: 0, y: 0 });
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    cancelAnimationFrame(inertia.current);
    showTools();
    const o = zNow.current;
    if (e.ctrlKey || e.metaKey) {
      // A trackpad pinch (or ⌘ and the wheel): zoom where the pointer is.
      setAnim(false);
      return setZ(clamp(zoomAt(o, Math.max(1, o.s * Math.exp(-e.deltaY / 100)), e.clientX, e.clientY)));
    }
    if (o.s > 1.01) return setAnim(false), setZ(clamp({ s: o.s, x: o.x - e.deltaX, y: o.y - e.deltaY }));
    // At fit, a sideways two-finger swipe pulls the strip and steps, once per swipe.
    const w = wheelX.current;
    const now = Date.now();
    if (now - w.t > 400) w.sum = 0;
    w.t = now;
    if (v.items.length < 2 || sliding.current || Math.abs(w.sum) > 1e5) return;
    w.sum += e.deltaX;
    clearTimeout(w.back);
    if (Math.abs(w.sum) > 80) {
      const d = w.sum > 0 ? 1 : -1;
      w.sum = -1e6 * d;
      return slide(d);
    }
    if (reduced()) return;
    setAnim(false);
    setDrag({ x: -w.sum, y: 0 });
    w.back = window.setTimeout(() => ((w.sum = 0), setAnim(true), setDrag({ x: 0, y: 0 })), 140);
  };

  const full = mediaUrl(m);
  const name = m.name ?? `ducter-${m.id.slice(0, 8)}.${m.type.split("/")[1] === "jpeg" ? "jpg" : m.type.split("/")[1]}`;
  const fileOf = async () => {
    const b = await (await mediaFetch(m)).blob();
    return new File([b], name, { type: m.type });
  };
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  const canShare = typeof nav.share === "function";
  const save = async () => {
    // On a phone the share sheet is where Save Image lives; elsewhere a download.
    if (canShare && /iPhone|iPad|Android/.test(navigator.userAgent)) {
      try {
        const f = await fileOf();
        if (!nav.canShare || nav.canShare({ files: [f] })) return void (await nav.share({ files: [f] }));
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
      }
    }
    const a = document.createElement("a");
    a.href = `${full}&dl=1`;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
  const share = async () => {
    try {
      const f = await fileOf();
      await nav.share(nav.canShare?.({ files: [f] }) === false ? { url: full } : { files: [f] });
    } catch (err) {
      if ((err as Error).name !== "AbortError") A.toast(t("media.failed"));
    }
  };
  const copy = async () => {
    try {
      // Clipboards take PNG everywhere; anything else is drawn to PNG first.
      const blob = (async () => {
        const b = await (await mediaFetch(m)).blob();
        if (b.type === "image/png") return b;
        const d = await decode(b);
        try {
          return (await draw(d.src, d.w, d.h, 8192, "image/png", 1, false))!.blob;
        } finally {
          d.close();
        }
      })();
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      A.toast(t("media.copy.failed"));
    }
  };
  const from = m.from?.taskId;
  const ttl = from ? taskTitle(from) : "";
  const dim = Math.max(0, 1 - Math.abs(drag.y) / 420);
  const still = !anim || !!start.current;
  const near = [-1, 0, 1].flatMap((k) => (v.items[index + k] ? [{ k, r: v.items[index + k]! }] : []));
  return (
    <div
      class={`viewer${closing ? " closing" : ""}${zoomed ? " zoomed" : ""}${tools && chrome ? "" : " tools-off"}${chrome ? "" : " chrome-off"}`}
      role="dialog"
      aria-modal="true"
      aria-label={t("media.viewer", index + 1, v.items.length)}
      onPointerMove={(e) => e.pointerType !== "touch" && showTools()}
    >
      <div class="scrim" style={{ opacity: dim }} onClick={() => (zoomed ? toFit() : close())} />
      <ViewerTop dim={dim} index={index} count={v.items.length} close={close} />
      <div
        class={`stage${zoomed ? " can-pan" : ""}${zoomed && dragging ? " panning" : ""}`}
        ref={stage}
        onPointerDown={onDown as any}
        onPointerMove={onMove as any}
        onPointerUp={onUp as any}
        onPointerCancel={onUp as any}
        onWheel={onWheel as any}
        onClick={() => {
          const to = stageClick(bare.current.on, bare.current.moved, z.s);
          if (to === "fit") toFit();
          else if (to === "close") close();
        }}
      >
        <div class={`v-strip${still ? " still" : ""}`} style={{ transform: `translateX(${drag.x}px)` }}>
          {near.map(({ k, r }) => (
            <Slide key={r.id} m={r} k={k} stage={st} current={k === 0} {...(k === 0 ? { imgRef: img } : {})} z={z} pull={k === 0 ? drag.y : 0} still={still} rot={k === 0 ? rot : 0} onSize={() => setTick((n) => n + 1)} />
          ))}
        </div>
      </div>
      {/* D842: the tools, a small clay pill, built from the shared controls. */}
      <div
        class={`v-tools${tools && chrome ? "" : " off"}`}
        role="toolbar"
        aria-label={t("media.tools")}
        onPointerEnter={() => holdTools(true)}
        onPointerLeave={() => holdTools(false)}
      >
        <IconBtn
          label={t("media.zoomOut")}
          tip={t("media.zoomOut.key")}
          disabled={z.s <= (minZoom < 0.999 ? minZoom + 0.001 : 1.001)}
          onClick={() => zoomStep(-1)}
        >
          <MinusMark />
        </IconBtn>
        <Btn
          kind="text"
          size="sm"
          class="v-level"
          label={level.fit ? t("media.fit") : `${level.pct}%`}
          about={level.fit ? t("media.actual.key") : t("media.fit.key")}
          onClick={levelToggle}
        />
        <IconBtn label={t("media.zoomIn")} tip={t("media.zoomIn.key")} disabled={z.s >= maxZoom - 0.001} onClick={() => zoomStep(1)}>
          <PlusMark />
        </IconBtn>
        <span class="v-sep" aria-hidden="true" />
        <IconBtn label={t("media.rotate")} tip={t("media.rotate.key")} onClick={rotate}>
          <RotateMark />
        </IconBtn>
      </div>
      {/* D842: the navigator only while zoomed past fit, and only where there is room. */}
      {navShown && (
        <div
          class="v-nav"
          role="group"
          aria-label={t("media.navigator")}
          onPointerDown={navDown}
          onPointerMove={navMove}
          onPointerUp={navUp}
          onPointerCancel={navUp}
        >
          <img src={mediaUrl(m)} alt="" draggable={false} />
          <span
            class="v-nav-eye"
            aria-hidden="true"
            style={{ left: `${(eye?.left ?? 0) * 100}%`, top: `${(eye?.top ?? 0) * 100}%`, width: `${(eye?.width ?? 1) * 100}%`, height: `${(eye?.height ?? 1) * 100}%` }}
          />
        </div>
      )}
      <ViewerSteps dim={dim} index={index} count={v.items.length} slide={slide} />
      <div class={`v-bar${chrome ? "" : " off"}`} style={{ opacity: dim }}>
        {from && (
          <button type="button" class="from" onClick={() => ((A.viewer = undefined), A.go({ name: "task", id: from }))}>
            {t("media.from", ttl || t("media.task"))}
          </button>
        )}
        <span class="grow" />
        <button type="button" class="btn text" onClick={save}>
          {t("media.save")}
        </button>
        {canShare && (
          <button type="button" class="btn text" onClick={share}>
            {t("media.share")}
          </button>
        )}
        {typeof ClipboardItem !== "undefined" && (
          <button type="button" class={`btn text${copied ? " done" : ""}`} onClick={copy}>
            {copied ? t("media.copied") : t("media.copy")}
          </button>
        )}
      </div>
    </div>
  );
}

export { isImageType };
