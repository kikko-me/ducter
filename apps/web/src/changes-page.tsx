// D1285: 改动 / Changes as one scroll: every file's change under its name, in the order worth reading (the home's
// rule, protocol read-order.ts), with what says nothing new closed at the end and saying why. A file's lines are
// asked for as it comes near and given back once it is far, so 60 files cost what a screenful does.
import { patchLines, type PatchLine } from "@ducter/protocol";
import type { Made, WbAlike } from "@ducter/protocol/src/read-order.ts";
import type { WbAnswer, WbChange } from "@ducter/protocol/src/workbench.ts";
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { A } from "./app.ts";
import { benchTalk } from "./bench-talk.ts";
import { pressedIn, tellsWhy, useWhyPlace } from "./why-place.ts";
import { copyAndSay } from "./conv-copy.ts";
import { Btn, Chev, MoreButton, SectionHead, Seg } from "./controls.tsx";
import { escHtml, hlLines } from "./hl.ts";
import { boxIn, EditedSince, editsIn, leftChanges, LooseEdits } from "./line-edit.tsx";
import { CodeRows, sendLines, toldAndQuiet } from "./line-quotes.tsx";
import { Menu, MenuItem } from "./menu.tsx";
import { usePhone } from "./wide.ts";
import { Ways } from "./refusal.tsx";
import { byRule, endsInView, movedOn, notReached, STILL_MS, THERE_MS, toRead } from "./changes-since.ts";
import { stamp } from "./format.ts";
import { attention, placeOf, type Task } from "./store.ts";
import { ask } from "./workbench-ask.ts";
import { Counts, dataOf, FileMark, loadChanges, loadDiff, openInFiles, revert, SINCE, split } from "./workbench.tsx";
import { markHtml, rowMarks } from "./word-marks.ts";

const t = (k: string, ...a: unknown[]) => A.L.t(k, ...a);
const PICTURE = /\.(?:png|jpe?g|gif|webp|avif|ico|bmp)$/i;

/** What the person asked for, their own first words and their latest: the change is read against them. */
export function askedOf(task: Task): { first: string; last?: string } | undefined {
  const own = (benchTalk.blocks?.(task) ?? []).flatMap((b) => ((b.k === "you" && !b.about && !b.agreed) || (b.k === "brief" && b.by === "you") || (b.k === "partner" && b.yours) ? [b.text.trim()] : [])).filter(Boolean);
  if (!own.length) return undefined;
  return { first: own[0]!, ...(own.length > 1 ? { last: own.at(-1)! } : {}) };
}

function Asked({ task }: { task: Task }) {
  const [open, setOpen] = useState(false);
  const a = askedOf(task);
  if (!a) return null;
  return (
    <button type="button" class={`wb-asked${open ? " open" : ""}`} aria-expanded={open} onClick={() => setOpen(!open)}>
      <span dir="auto">
        <b>{t("changes.asked")}</b>
        {a.first}
      </span>
      {a.last && (
        <span dir="auto">
          <b>{t("changes.asked.later")}</b>
          {a.last}
        </span>
      )}
    </button>
  );
}

/** Every file by name: the way to one of them. */
function FileList({ files, go }: { files: WbChange[]; go: (f: WbChange) => void }) {
  return (
    <ul class="wb-list wb-jump">
      {files.map((f) => {
        const [dir, name] = split(f.path);
        return (
          <li key={f.path}>
            <button class={`wb-row st-${f.status}`} onClick={() => go(f)}>
              <FileMark status={f.status} />
              <span class="wb-path">
                <span class="nm">{name}</span>
                {dir && <span class="dir">{dir.replace(/\/$/, "")}</span>}
              </span>
              <Counts c={f} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const sumOf = (fs: readonly WbChange[]) => ({ adds: fs.reduce((s, f) => s + (f.adds ?? 0), 0), dels: fs.reduce((s, f) => s + (f.dels ?? 0), 0) });

/** The rows' code in colour, each side read as its own text, and the words that changed marked. */
function coloured(rows: PatchLine[], path: string): string[] {
  const olds = hlLines(rows.filter((l) => l.k !== "add" && l.k !== "hunk").map((l) => l.text).join("\n"), path);
  const news = hlLines(rows.filter((l) => l.k !== "del" && l.k !== "hunk").map((l) => l.text).join("\n"), path);
  const marks = rowMarks(rows);
  let i = 0, j = 0;
  return rows.map((l, n) => (l.k === "hunk" ? escHtml(l.text) : markHtml(l.k === "del" ? olds[i++]! : l.k === "add" ? news[j++]! : (i++, news[j++]!), marks.get(n) ?? [])));
}

function DiffBody({ task, f, since }: { task: Task; f: WbChange; since: boolean }) {
  const d = dataOf(task.id);
  const diff = d.diffs.get((since ? SINCE : "") + f.path);
  const rows = useMemo(() => (diff && "patch" in diff ? patchLines(diff.patch) : []), [diff]);
  const html = useMemo(() => coloured(rows, f.path), [rows, f.path]);
  const picture = PICTURE.test(f.path) && f.status !== "deleted";
  if (picture && (f.binary || (diff && "binary" in diff && diff.binary))) return <Picture task={task} path={f.path} stamp={d.seq} />;
  if (f.binary) return <p class="bench-note quiet fc-say">{t("wb.diff.binary")}</p>;
  if (!diff) return <p class="bench-note quiet fc-say">{t("task.loading")}</p>;
  if ("err" in diff) return <p class="bench-note fc-say">{diff.err}</p>;
  if (diff.binary) return <p class="bench-note quiet fc-say">{t("wb.diff.binary")}</p>;
  if (!rows.length && !editsIn(task, f.path, rows).length) return <p class="bench-note quiet fc-say">{t(since ? "changes.since.same" : moved(f) ? "changes.moved.same" : f.status === "renamed" ? "changes.renamed.same" : f.status === "added" ? "changes.empty" : "wb.diff.same")}</p>;
  return (
    <>
      <CodeRows key={f.path} task={task} path={f.path} rows={rows} html={html} among since={!!("since" in diff && diff.since)} />
      {diff.truncated && <p class="bench-note quiet fc-say">{t("wb.diff.cut")}</p>}
    </>
  );
}

function Picture({ task, path, stamp }: { task: Task; path: string; stamp: number }) {
  const [a, setA] = useState<Extract<WbAnswer, { op: "read" }> | "none" | undefined>();
  useEffect(() => {
    let on = true;
    void ask(task.id, { op: "read", path }).then((r) => on && setA(r as Extract<WbAnswer, { op: "read" }>), () => on && setA("none"));
    return () => void (on = false);
  }, [task.id, path, stamp]);
  if (!a) return <p class="bench-note quiet fc-say">{t("task.loading")}</p>;
  if (a === "none" || !a.image) return <p class="bench-note quiet fc-say">{t("wb.file.binary")}</p>;
  return (
    <div class="wb-image fc-pic">
      <img src={a.image} alt={split(path)[1]} />
    </div>
  );
}

/** Renamed only by its folder: its own name says nothing of what happened. */
const moved = (f: WbChange) => f.status === "renamed" && !!f.from && split(f.from)[1] === split(f.path)[1];

/** Closed unless opened: a deleted file, and one inside a closed group (its change is shown over it). */
const startsShut = byRule;
const isShut = (task: Task, f: WbChange) => dataOf(task.id).folds.get(f.path) ?? startsShut(f);

/** About how tall a file's change is before it is read, so the scroll bar tells the truth. */
const guess = (f: WbChange) => (f.binary ? 60 : (((f.adds ?? 0) + (f.dels ?? 0)) > 300 ? 122 : ((f.adds ?? 0) + (f.dels ?? 0)) * 1.3 + 8) * 21);

/** The shortest folder that tells files of one name apart, for a phone's narrow head: index.ts of api, of web. */
export function tellApart(files: readonly { path: string }[]): Map<string, string> {
  const by = new Map<string, string[][]>();
  const at = files.map((f) => f.path.split("/"));
  for (const p of at) by.set(p.at(-1)!, [...(by.get(p.at(-1)!) ?? []), p.slice(0, -1)]);
  const out = new Map<string, string>();
  for (const p of at) {
    const dirs = by.get(p.at(-1)!)!, own = p.slice(0, -1);
    if (dirs.length < 2 || !own.length) continue;
    let n = 1;
    const tail = () => own.slice(-n).join("/");
    while (n < own.length && dirs.filter((d) => d.slice(-n).join("/") === tail()).length > 1) n++;
    out.set(p.join("/"), tail());
  }
  return out;
}

function FileCard({ task, f, aim, since = false, note }: { task: Task; f: WbChange; aim: { current?: string }; /** Its lines against their last look. */ since?: boolean; note?: string }) {
  const d = dataOf(task.id);
  const box = useRef<HTMLElement>(null);
  const more = useRef<HTMLSpanElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [menu, setMenu] = useState(false);
  const shut = isShut(task, f);
  const [dir, name] = split(f.path);
  const files = d.changes?.files;
  const key = (since ? SINCE : "") + f.path;
  const diff = d.diffs.get(key);
  const typing = boxIn(task.id, f.path); // its lines stand still under their hands
  const whole = f.binary || (!!diff && "patch" in diff && !diff.truncated);
  const tell = useMemo(() => tellApart(files ?? []), [files]).get(f.path);
  // Its lines come as it comes near, and are read again when the change moved on.
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver !== "function") return setNear(true);
    // What is being written or picked in it stays, however far it is scrolled.
    const io = new IntersectionObserver(([e]) => setNear(e!.isIntersecting || el.contains(document.activeElement)), { root: el.closest(".bench-page"), rootMargin: "1200px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (near && !shut && !typing && !f.binary && d.got.get(key) !== d.seq) void loadDiff(task, f.path, since);
  }, [near, shut, typing, d.seq, key, f.binary]);
  // Far away it keeps its place. Where the browser doesn't hold the page still as a file above
  // turns out taller or shorter (Safari), the page is moved by as much.
  const holds = typeof CSS !== "undefined" && CSS.supports?.("overflow-anchor", "auto");
  useLayoutEffect(() => {
    const el = body.current;
    if (!el || !near || shut || typeof ResizeObserver !== "function") return;
    let was = d.tall.get(key) ?? guess(f);
    const ro = new ResizeObserver(() => {
      const h = el.offsetHeight, by = h - was;
      if (!h) return;
      was = h;
      d.tall.set(key, h);
      const page = el.closest<HTMLElement>(".bench-page");
      if (!page || !by) return;
      if (aim.current) return void toFile(page, aim.current);
      if (!holds && el.getBoundingClientRect().bottom < page.getBoundingClientRect().top) page.scrollTop += by;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [near, shut, key]);
  const set = (to: boolean) => (d.folds.set(f.path, to), A.changed());
  const canRevert = (placeOf(task).kind === "repo" || placeOf(task).kind === "folder") && attention(task) !== "working";
  const say = f.clash ? t("changes.clash") : f.status === "added" ? (since ? undefined : t("wb.status.added")) : f.status === "deleted" ? t("wb.status.deleted") : f.status === "renamed" && f.from ? moved(f) ? t("changes.moved", split(f.from)[0].replace(/\/$/, "") || "/") : t("wb.status.renamed", split(f.from)[1]) : "";
  return (
    <section class={`fc st-${since && f.status === "added" ? "modified" : f.status}${shut ? " shut" : ""}${f.clash ? " clash" : ""}`} data-file={f.path} ref={box} aria-label={f.path}>
      <header class="fh">
        <button type="button" class="fh-fold" aria-expanded={!shut} title={f.path} onClick={() => set(!shut)}>
          <Chev open={!shut} />
          <span class="wb-path">
            <span class="nm">{name}</span>
            {dir && <span class="dir">{dir.replace(/\/$/, "")}</span>}
            {tell && <span class="tell">{tell}</span>}
          </span>
          {say && <span class="wb-st" title={f.from}>{say}</span>}
          {note ? <span class="wb-st note">{note}</span> : !since && <Counts c={f} />}
        </button>
        <span ref={more}>
          <MoreButton label={t("changes.more", name)} open={menu} onClick={() => setMenu(!menu)} />
        </span>
        {menu && (
          <Menu class="pmenu" label={name} anchor={more} onClose={() => setMenu(false)}>
            {f.status !== "deleted" && <MenuItem onClick={() => (setMenu(false), openInFiles(task, f.path))}>{t("wb.open.file")}</MenuItem>}
            <MenuItem onClick={() => (setMenu(false), void copyAndSay(f.path, (ok) => A.toast(t(ok ? "changes.copied" : "changes.copy.failed"))))}>{t("changes.copy")}</MenuItem>
            {canRevert && <MenuItem onClick={() => (setMenu(false), (d.revert = f.path), A.changed())}>{t("wb.revert")}</MenuItem>}
          </Menu>
        )}
      </header>
      {d.revert === f.path && (
        <div class="card confirm wb-confirm" role="alert">
          <div class="said">{t("wb.revert.ask", name)}</div>
          <div class="btns">
            <Btn kind="primary" label={t("wb.revert.go")} onClick={() => void revert(task, f.path)} />
            <Btn kind="text" label={t("wb.cancel")} onClick={() => ((d.revert = undefined), A.changed())} />
          </div>
        </div>
      )}
      {!shut && (near ? <div class={`fc-body${f.binary || (diff && "patch" in diff) ? " read-in" : ""}${whole ? " whole-in" : ""}`} ref={body}><DiffBody task={task} f={f} since={since} /></div> : <div class="fc-body" style={{ height: `${d.tall.get(key) ?? guess(f)}px` }} />)}
    </section>
  );
}

/** Files that say nothing one by one: one closed card, saying what they are; opened, each file is there. */
function Shut({ task, id, title, why, files, children, aim, plain }: { task: Task; id: string; title: string; why?: string; files: WbChange[]; children?: ComponentChildren; aim: { current?: string }; /** No counts: they are nothing new. */ plain?: boolean }) {
  const d = dataOf(task.id);
  const open = d.groups.has(id);
  return (
    <>
      <section class="fc shut whole">
        <header class="fh">
          <button type="button" class="fh-fold" aria-expanded={open} onClick={() => (open ? d.groups.delete(id) : d.groups.add(id), A.changed())}>
            <Chev open={open} />
            <span class="fh-words">
              <span class="st-t">{title}</span>
              {why && <span class="st-w">{why}</span>}
            </span>
            {!plain && <Counts c={sumOf(files)} />}
          </button>
        </header>
        {children}
      </section>
      {open && <div class="fc-in">{files.map((f) => <FileCard key={f.path} task={task} f={f} aim={aim} />)}</div>}
    </>
  );
}

function Alike({ task, a, i, files, aim }: { task: Task; a: WbAlike; i: number; files: WbChange[]; aim: { current?: string } }) {
  const rows = useMemo(() => a.lines.map((l): PatchLine => ({ k: l.k, text: l.text })), [a]);
  const html = useMemo(() => coloured(rows, files[0]!.path), [rows, files[0]!.path]);
  const all = files.every((f) => f.test) ? "tests" : "files";
  return (
    <Shut task={task} id={`alike:${i}`} files={files} aim={aim} title={t(`changes.alike.${all}`, files.length)} why={a.besides ? t(a.besides === 1 ? "changes.alike.besides.one" : "changes.alike.besides", a.besides) : undefined}>
      <div class="code wdiff fc-once">
        {rows.map((l, n) => (
          <div key={n} class={`wl ${l.k}`}>
            <span class="sg">{l.k === "add" ? "+" : "−"}</span>
            <span class="tx" dangerouslySetInnerHTML={{ __html: html[n] || " " }} />
          </div>
        ))}
      </div>
    </Shut>
  );
}

function toFile(page: HTMLElement, path: string | HTMLElement) {
  const el = typeof path !== "string" ? path : [...page.querySelectorAll<HTMLElement>("[data-file]")].find((x) => x.dataset.file === path);
  if (!el) return false;
  const bar = page.querySelector<HTMLElement>(".wb-sum")?.offsetHeight ?? 0;
  page.scrollTop += el.getBoundingClientRect().top - page.getBoundingClientRect().top - bar - 6;
  return true;
}

/** What was passed by, where there was something to miss: how many files' ends never came on the screen, and the way
 *  to the first; else that every one did. It says what was shown, never that it was read. */
function Reached({ task }: { task: Task }) {
  const d = dataOf(task.id), c = d.changes;
  const box = useRef<HTMLParagraphElement>(null);
  // Longer than a screen, and whose end stands in view now: those are about to count.
  const [at, setAt] = useState<{ long: boolean; ends: string }>({ long: false, ends: "" });
  const look = () => {
    const all = box.current?.closest<HTMLElement>(".wb-changes"), page = all?.closest<HTMLElement>(".bench-page");
    if (!all || !page) return;
    const long = box.current!.getBoundingClientRect().top - all.getBoundingClientRect().top > page.clientHeight;
    const ends = endsInView(page).map((e) => e.path).join("\n");
    if (long !== at.long || ends !== at.ends) setAt({ long, ends });
  };
  const now = useRef(look);
  now.current = look;
  useLayoutEffect(look);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver !== "function") return;
    const io = new IntersectionObserver(() => now.current(), { root: el.closest(".bench-page") });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const shut = (f: WbChange) => byRule(f) && d.folds.get(f.path) !== false;
  const left = at.long && c && d.keepsSeen !== false ? notReached(c.files, c.more, c.look, d.saw, shut, d.past) : undefined;
  const ends = at.ends.split("\n"), passed = left?.filter((f) => !ends.includes(f.path) && d.toldSeen.get(f.path) !== f.version);
  return (
    <p class="wb-reached" ref={box}>
      {passed?.length ? <Btn kind="text" size="sm" class="flush" chev label={t(passed.length === 1 ? "changes.left.one" : "changes.left", passed.length)} onClick={() => (revealFile(task, passed[0]!.path), A.changed())} /> : left && !left.length ? t(c!.files.some(shut) ? "changes.reached.open" : "changes.reached") : null}
    </p>
  );
}

/** The end of the scroll: what is quoted goes from here, else the result's own buttons. */
function End({ task, phone }: { task: Task; phone: boolean }) {
  const n = A.lineQuotes.get(task.id)?.length ?? 0;
  const end = useRef<HTMLDivElement>(null);
  useWhyPlace(task.id, "end", !n && !toldAndQuiet(task, A.linesTold.get(task.id)) && !!benchTalk.acts?.(task), () => A.changed());
  const no = !!task.acted && !task.acted.ok && tellsWhy(task.id, "end");
  // Pressed here, what it says comes into view with its ways on.
  useLayoutEffect(() => {
    const page = end.current?.closest(".bench-page")?.getBoundingClientRect(), at = end.current?.getBoundingClientRect();
    if (no && page && at && at.top < page.bottom && at.bottom > page.bottom) end.current!.scrollIntoView({ block: "end" });
  }, [no]);
  if (n && phone) return null; // the sheet's foot has it
  // Just told what isn't right, it isn't offered to merge as it was, least of all under the same press.
  const acts = n || toldAndQuiet(task, A.linesTold.get(task.id)) ? null : benchTalk.acts?.(task);
  return (
    <div class="wb-end" ref={end} {...pressedIn("end")}>
      <EditedSince task={task} />
      <Reached task={task} />
      {n > 0 ? <Btn kind="primary" size="sm" label={t(n === 1 ? "lines.send.one" : "lines.send.n", n)} onClick={() => void sendLines(task)} /> : acts}
    </div>
  );
}

/** The keyboard through the whole change: the arrows go on from file to file, N and P by file, ⌘Return
 *  sends what is quoted. A closed file is stopped at by its name, and Return opens it. */
function pageKeys(e: KeyboardEvent, page: HTMLElement, task: Task) {
  const at = e.target as HTMLElement;
  if (e.defaultPrevented || e.altKey || at.closest("input, textarea, select, [contenteditable], [role=menu], .wb-jump, .line-note, .line-edit, .line-edit-said")) return;
  const own = () => (e.preventDefault(), e.stopPropagation());
  if (e.metaKey || e.ctrlKey) {
    if (e.key === "Enter" && !e.shiftKey && A.lineQuotes.get(task.id)?.length) own(), sendLines(task);
    return;
  }
  const by = e.shiftKey ? 0 : e.key === "n" || e.key === "ArrowDown" ? 1 : e.key === "p" || e.key === "ArrowUp" ? -1 : 0;
  if (!by) return;
  const step = e.key === "n" || e.key === "p";
  const cards = [...page.querySelectorAll<HTMLElement>(".fc")];
  const here = at.closest<HTMLElement>(".fc");
  const onName = !!at.closest(".fh-fold");
  if (!step && here && !onName && !at.classList.contains("code")) return; // a button inside: its own
  const d = dataOf(task.id);
  const enter = (fc: HTMLElement, last: boolean) => {
    const path = fc.dataset.file, fold = fc.querySelector<HTMLElement>(".fh-fold");
    if (!fold) return;
    if (step || !last) toFile(page.closest<HTMLElement>(".bench-page")!, fc);
    // By its name first; its lines take over once they are here.
    fold.focus({ preventScroll: step || !last });
    d.keyTo = path && !fc.classList.contains("shut") ? { path, last } : undefined;
    A.changed();
  };
  let i = here ? cards.indexOf(here) + by : by > 0 ? 0 : -1;
  if (!step && here && onName && by > 0 && here.dataset.file && !here.classList.contains("shut") && here.querySelector(".code.pickable")) i = cards.indexOf(here);
  const to = cards[i];
  if (!to) return step ? own() : undefined;
  own();
  enter(to, !step && by < 0);
}

/** The page notes what was on the screen: a file whose end was in view a moment, while somebody was there. */
function useSeen(task: Task, box: { current: HTMLElement | null }, on: boolean) {
  useEffect(() => {
    const page = box.current?.closest<HTMLElement>(".bench-page");
    const d = dataOf(task.id);
    if (!page || !on) return;
    let touched = Date.now(), timer = 0, was = new Map<string, number>(), folded = new Set<string>();
    // Since when each end is in view: slow reading scrolls all the time, a flick past the end is no look at it.
    const ends = () => {
      const now = Date.now();
      const at = endsInView(page);
      was = new Map(at.map((e) => [e.path, was.get(e.path) ?? now]));
      folded = new Set(at.filter((e) => e.folded).map((e) => e.path));
    };
    const look = () => {
      timer = 0;
      ends();
      if (document.visibilityState === "hidden" || Date.now() - touched > THERE_MS || d.keepsSeen === false) return;
      const now = Date.now(), long = [...was].filter(([, at]) => now - at >= STILL_MS).map(([p]) => p);
      if (was.size > long.length) again();
      const files = long.flatMap((path) => {
        const f = d.changes?.files.find((x) => x.path === path), diff = d.diffs.get(path), since = d.diffs.get(SINCE + path);
        const version = f?.binary ? f.version : [d.since ? since : undefined, diff].map((x) => (x && "patch" in x ? x.version : undefined)).find(Boolean);
        if (version && folded.has(path)) {
          if (d.past.get(path) !== version) d.past.set(path, version), A.changed();
          return [];
        }
        return version && d.toldSeen.get(path) !== version ? [{ path, version }] : [];
      });
      if (!files.length || !d.visit) return;
      const saw = d.saw, asked = d.toldSeen;
      for (const f of files) asked.set(f.path, f.version);
      void ask(task.id, { op: "seen", visit: d.visit, files }).then(
        (a) => {
          for (const p of (a as Extract<WbAnswer, { op: "seen" }>).kept) saw.set(p, files.find((f) => f.path === p)!.version);
          A.changed();
        },
        (e) => {
          if ((e as { error?: string }).error === "unsupported") d.keepsSeen = false;
          for (const f of files) asked.delete(f.path); // told again when it stands still once more
        },
      );
    };
    const again = () => {
      clearTimeout(timer);
      const now = Date.now(), due = [...was.values()].filter((at) => now - at < STILL_MS).map((at) => STILL_MS - (now - at));
      timer = window.setTimeout(look, Math.max(30, Math.min(STILL_MS, ...due)));
    };
    const moved = () => (ends(), timer || again());
    const here = () => ((touched = Date.now()), timer || again());
    // Out of sight nothing is read: back, what moved meanwhile is.
    const hid = () => (document.visibilityState === "hidden" ? void (d.left = Date.now()) : (here(), void loadChanges(task)));
    // Lines arriving move nothing: looked at again as the page grows.
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(again) : undefined;
    ro?.observe(box.current!);
    page.addEventListener("scroll", moved, { passive: true });
    for (const k of ["pointermove", "pointerdown", "keydown", "wheel", "touchstart"]) window.addEventListener(k, here, { passive: true });
    document.addEventListener("visibilitychange", hid);
    again();
    return () => {
      clearTimeout(timer);
      ro?.disconnect();
      d.left = Date.now();
      page.removeEventListener("scroll", moved);
      for (const k of ["pointermove", "pointerdown", "keydown", "wheel", "touchstart"]) window.removeEventListener(k, here);
      document.removeEventListener("visibilitychange", hid);
    };
  }, [task.id, on]);
}

const lookedAt = (iso: string) => ((s) => t(/^\d+:/.test(s) ? "changes.looked.at" : "changes.looked", s))(stamp(A.L, iso));

export function ChangesPage({ task }: { task: Task }) {
  const d = dataOf(task.id);
  const c = d.changes;
  const box = useRef<HTMLDivElement>(null);
  const [list, setList] = useState(false);
  const aim = useRef<string>();
  const phone = usePhone();
  // Back from another page: where it was.
  useLayoutEffect(() => {
    const page = box.current?.closest<HTMLElement>(".bench-page");
    if (!page) return;
    if (d.top && !d.jump) page.scrollTop = d.top;
    const on = () => void (d.top = page.scrollTop);
    // Their own hand ends the way to a file.
    const free = () => void (aim.current = undefined);
    page.addEventListener("scroll", on, { passive: true });
    for (const k of ["wheel", "touchstart", "pointerdown", "keydown"]) page.addEventListener(k, free, { passive: true });
    return () => {
      page.removeEventListener("scroll", on);
      for (const k of ["wheel", "touchstart", "pointerdown", "keydown"]) page.removeEventListener(k, free);
    };
  }, [task.id, !!c]);
  // To one file: from the list, or from a quoted line.
  useLayoutEffect(() => {
    const page = box.current?.closest<HTMLElement>(".bench-page");
    if (!d.jump || !page) return;
    const to = d.jump;
    d.jump = undefined;
    aim.current = to;
    toFile(page, to);
    const id = setTimeout(() => void (aim.current === to && (aim.current = undefined)), 1500);
    return () => clearTimeout(id);
  });
  useSeen(task, box, !!c?.files.length);
  useEffect(() => () => leftChanges(task.id), [task.id]);
  // Opened by a press whose button is gone with it: the keyboard is here, not nowhere.
  useEffect(() => {
    if (c?.files.length && !phone && (document.activeElement ?? document.body) === document.body) box.current?.focus({ preventScroll: true });
  }, [task.id, !!c]);
  if (d.changesErr && !c)
    return (
      <div class="bench-note">
        <p>{d.changesErr}</p>
        {d.changesWhy && <Ways taskId={task.id} r={d.changesWhy} />}
      </div>
    );
  if (!c) return <p class="bench-note quiet">{t("task.loading")}</p>;
  if (!c.files.length) return <p class="bench-note">{t("wb.changes.none")}</p>;
  const look = movedOn(c.look) ? c.look : undefined;
  const since = !!look && !!d.since;
  const { read, same } = since ? toRead(c.files, look!) : { read: c.files, same: [] };
  const noteOf = (f: WbChange) => (!since ? undefined : look!.unseen.includes(f.path) ? t("changes.unseen") : look!.fresh.includes(f.path) && f.status !== "added" ? t("changes.fresh") : undefined);
  const card = (f: WbChange) => <FileCard key={(since ? SINCE : "") + f.path} task={task} f={f} aim={aim} since={since && look!.changed.includes(f.path)} note={noteOf(f)} />;
  const plain = read.filter((f) => !f.made && f.alike === undefined);
  const first = plain.filter((f) => !f.test), tests = plain.filter((f) => f.test);
  const made = (["generated", "packed", "lock", "snapshot"] as Made[]).map((k) => ({ k, files: read.filter((f) => f.made === k) })).filter((g) => g.files.length);
  const alike = (c.alike ?? []).map((a, i) => ({ a, i, files: read.filter((f) => f.alike === i) })).filter((g) => g.files.length);
  const closed = made.length + alike.length > 0;
  // A few files need no headings.
  const heads = read.length > 6 && [first.length, tests.length, closed].filter(Boolean).length > 1;
  return (
    <div class="wb-changes scroll-all" ref={box} tabIndex={-1} onKeyDown={(e) => pageKeys(e, e.currentTarget, task)}>
      <Asked task={task} />
      <div class="wb-sum">
        {look && (
          <Seg label={t("wb.tab.changes")} value={since ? "since" : "all"} options={[{ v: "since", label: t("changes.since") }, { v: "all", label: t("changes.all") }]} onPick={(v) => ((d.since = v === "since"), (d.top = 0), setList(false), box.current?.closest(".bench-page")?.scrollTo({ top: 0 }), A.changed())} />
        )}
        {since && <span class="grow" />}
        {since && <span class="wb-base">{lookedAt(look!.at)}</span>}
        {!since && <button type="button" class="wb-all" aria-expanded={list} onClick={() => setList(!list)}>
          {c.files.length + c.more === 1 ? t("wb.changes.files.one") : t("wb.changes.files", c.files.length + c.more)}
          <Chev open={list} />
        </button>}
        {!since && !(phone && look) && <Counts c={sumOf(c.files)} />}
        {!since && <span class="grow" />}
        {!phone && !look && <span class="wb-base">{c.kind === "repo" && c.base ? t("wb.changes.base", c.base) : t("wb.changes.folder")}</span>}
        {list && <FileList files={c.files} go={(f) => (setList(false), revealFile(task, f.path), A.changed())} />}
      </div>
      {heads && first.length > 0 && <SectionHead label={t("changes.first", first.length)} />}
      {first.map(card)}
      {heads && tests.length > 0 && <SectionHead label={t("changes.tests", tests.length)} />}
      {tests.map(card)}
      {heads && closed && <SectionHead label={t(!alike.length ? "changes.rest.made" : !made.length ? "changes.rest.alike" : "changes.rest")} />}
      {alike.map((g) => <Alike key={g.i} task={task} {...g} aim={aim} />)}
      {made.map((g) => (
        <Shut key={g.k} task={task} id={`made:${g.k}`} files={g.files} aim={aim} title={g.files.length === 1 ? split(g.files[0]!.path)[1]! : t(`changes.made.n.${g.k}`, g.files.length)} why={t(`changes.made.${g.k}`)} />
      ))}
      {since && look!.gone.map((p) => (
        <section key={p} class="fc shut whole back">
          <header class="fh">
            <span class="wb-path" title={p}>
              <span class="nm">{split(p)[1]}</span>
              <span class="dir">{split(p)[0].replace(/\/$/, "")}</span>
            </span>
            <span class="wb-st note">{t("changes.back")}</span>
          </header>
        </section>
      ))}
      {since && same.length > 0 && <Shut task={task} id="same" files={same} aim={aim} plain title={t(same.length === 1 ? "changes.same.one" : "changes.same", same.length)} />}
      {c.more > 0 && <p class="bench-note quiet">{t("wb.changes.more", c.more)}</p>}
      <LooseEdits task={task} />
      <End task={task} phone={phone} />
    </div>
  );
}

/** Opens a file's place in the scroll, its group and its fold with it. */
export function revealFile(task: Task, path: string) {
  const d = dataOf(task.id);
  const f = d.changes?.files.find((x) => x.path === path);
  // What isn't among what changed since is in the whole change.
  if (d.since && !(f && d.changes?.look && toRead(d.changes.files, d.changes.look).read.includes(f))) d.since = false;
  if (f?.alike !== undefined) d.groups.add(`alike:${f.alike}`);
  if (f?.made) d.groups.add(`made:${f.made}`);
  d.folds.set(path, false);
  d.jump = path;
}
