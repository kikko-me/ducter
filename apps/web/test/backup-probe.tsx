// D1212: the page backup-geometry.test.ts bundles and opens in headless Chrome: the real backup page of Settings
// and the real first page of a new Ducter, over the demo's own scenes. `show(where, scene)` draws one; `measure()`
// says where things stand and what doesn't fit.
import { render } from "preact";
import type { MoveView } from "@ducter/protocol/src/arrive.ts";
import { backupDemo, offers, placeOf } from "../demo-backup.ts";
import { A } from "../src/app.ts";
import { BK, BackupSettings, startBackup, theBackup } from "../src/backup-settings.tsx";
import { strings } from "../src/i18n.ts";
import { makeMove, MovePage, MV, startMove } from "../src/move.tsx";
import { Store } from "../src/store.ts";

const zh = location.hash !== "#en";
const NAME = zh ? "小雨的 MacBook Pro 16 英寸" : "Ada's MacBook Air (upstairs)";
A.S = new Store();
A.L = strings(zh ? "zh" : "en");
A.homeName = NAME;
const door = backupDemo({ zh, step: 1, still: () => true });
const places = offers(zh);
const drive = placeOf({ offer: "gd-1" }, zh);
const days = Array.from({ length: 14 }, (_, i) => ({ id: `${i}`, at: new Date(Date.UTC(2026, 11, 28 - i, 3, 12)).toISOString(), bytes: 1.31 * 1024 ** 3 }));
const others = [
  { place: { ...drive, at: `${drive.at} old copy` }, from: "studio-server", backups: days.slice(2, 9).map((d) => ({ ...d, id: `${d.id}#1` })) },
  { place: { ...drive, at: `${drive.at} 3` }, from: NAME, backups: days.slice(12).map((d) => ({ ...d, id: `${d.id}#2` })) },
];
const LESS = { n: 5, some: ["media/2026-10/beach.jpg", "saved/logins.json"] };
const OLDER = { n: 7, some: [{ path: "media/2026-12/a long name for a thesis that goes on.md", at: "2026-12-14T03:12:00Z" }, { path: "apps/trip/trip.db", torn: true }, { path: "persona.json" }] };
const GAPS = [{ entries: 96, to: "2026-10-30T09:10:00Z" }, { entries: 1204, from: "2026-12-18T21:40:00Z", to: "2026-12-21T08:05:00Z" }, { entries: 412, from: "2026-12-24T03:10:00Z", to: "2026-12-24T09:32:00Z" }];
const choose = { at: "choose", copies: [], places } as const;
const ARRIVE: Record<string, MoveView> = {
  bare: { arriving: { at: "choose", copies: [] } }, // a fresh server: no drive, no disk
  from: { arriving: choose },
  picked: { arriving: choose },
  bucket: { arriving: choose },
  passphrase: { arriving: choose, broke: { why: "passphrase", place: drive } },
  nothing: { arriving: choose, broke: { why: "nothing", place: drive } },
  not_allowed: { arriving: choose, broke: { why: "not_allowed", place: drive } },
  looking: { arriving: { at: "looking", place: drive } },
  looking_asks: { arriving: { at: "looking", place: drive, asks: true } },
  found: { arriving: { at: "found", place: drive, from: NAME, backups: days } },
  found_less: { arriving: { at: "found", place: drive, from: NAME, backups: days.map((d, i) => (i ? d : { ...d, without: 3 })) } },
  found_older: { arriving: { at: "found", place: drive, from: NAME, backups: days.map((d, i) => (i ? d : { ...d, older: 2, without: 3, missing: 1204 })) } },
  received_older: { arriving: { at: "received", from: NAME, asOf: days[0]!.at, entries: 48_213, copy: true, older: OLDER, without: LESS } },
  arrived_older: { arriving: { at: "arrived", from: NAME, entries: 48_213, asOf: days[0]!.at, redo: [], older: OLDER } },
  found_gap: { arriving: { at: "found", place: drive, from: NAME, backups: days.map((d, i) => (i < 4 ? { ...d, missing: 1204 } : d)) } },
  found_gap_whole: { arriving: { at: "found", place: drive, from: NAME, backups: days.map((d, i) => (i < 4 ? { ...d, missing: 1204 } : d)) } },
  found_gap_all: { arriving: { at: "found", place: drive, from: NAME, backups: days.map((d, i) => (i < 4 ? { ...d, missing: 1204, ...(i ? { without: 12 } : {}) } : d)) } },
  received_gap: { arriving: { at: "received", from: NAME, asOf: days[0]!.at, entries: 48_213, copy: true, missing: GAPS.slice(1, 2) } },
  received_gap_several: { arriving: { at: "received", from: NAME, asOf: days[0]!.at, entries: 48_213, copy: true, missing: GAPS, without: LESS } },
  arrived_late: { arriving: { at: "arrived", from: NAME, entries: 48_213, asOf: days[0]!.at, redo: [], came: { n: 2, some: [{ path: "From the backup/keys.env", at: days[0]!.at, what: "keys" }, { path: "From the backup/projects.json", what: "own" }] }, damaged: true } },
  arrived_aside: { arriving: { at: "arrived", from: NAME, entries: 48_213, asOf: days[0]!.at, copy: true, whole: true, redo: [], aside: { at: "/home/ada/.ducter-before-2026-12-29-0912", what: ["talk", "saved", "settings"] } } },
  arrived_gap: { arriving: { at: "arrived", from: NAME, entries: 48_213, asOf: days[0]!.at, redo: [], missing: GAPS } },
  found_unread: { arriving: { at: "found", place: drive, from: NAME, backups: days, unread: days[0]!.at } },
  found_no_space: { arriving: { at: "found", place: drive, from: NAME, backups: days }, broke: { why: "no_space", need: 2.6 * 1024 ** 3, free: 0.4 * 1024 ** 3 } },
  received_less: { arriving: { at: "received", from: NAME, asOf: days[1]!.at, entries: 48_213, copy: true, without: { n: 5, some: ["media/2026-10/beach.jpg", "saved/logins.json"] } } },
  found_damaged: { arriving: { at: "found", place: drive, from: NAME, backups: days.map((d, i) => (i ? d : { ...d, damaged: true })) }, broke: { why: "damaged" } },
  found_more: { arriving: { at: "found", place: drive, from: NAME, backups: days, more: others } },
  found_more_damaged: { arriving: { at: "found", place: drive, from: NAME, backups: days.map((d, i) => (i ? d : { ...d, damaged: true })), more: others }, broke: { why: "damaged" } },
  stuck_less: { arriving: { at: "received", from: NAME, asOf: days[1]!.at, entries: 48_213, without: LESS }, broke: { why: "wrong_code" } },
  arrived_less: { arriving: { at: "arrived", from: NAME, entries: 48_213, asOf: days[0]!.at, redo: [], without: LESS } },
  receiving: { arriving: { at: "receiving", got: 1023.9 * 1024 ** 2, size: 12.8 * 1024 ** 3, copy: true } },
} as never;
const base = new URL("http://127.0.0.1:1/");
let moving: MoveView = ARRIVE.from!;
globalThis.fetch = (async (u: URL, init?: RequestInit) => (u.pathname === "/move" ? Response.json(moving) : ((await door(new Request(u, init), u)) ?? Response.json({})))) as never;
startBackup(() => base, () => undefined);
const move = makeMove(() => base, () => undefined);
startMove(move, () => {});

const app = document.getElementById("app")!;
let drawn: () => void = () => {};
A.changed = () => drawn();
const frames = () => new Promise<void>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => (document.getAnimations().forEach((a) => Number.isFinite(a.effect?.getComputedTiming().endTime) && a.finish()), requestAnimationFrame(() => ok())))));

/** `scene+new`: asked before a new passphrase; `scene+places`: about to change the place. */
async function show(where: "settings" | "arrive", what: string) {
  const [scene, asked] = what.split("+") as [string, string?];
  render(null, app); // first: a page that goes forgets what was asked on it
  if (where === "settings") {
    const u = new URL(`/backup/demo?scene=${scene}&still=1`, base);
    await door(new Request(u), u);
    await theBackup()!.look();
    BK.ask = scene.startsWith("look_") ? { open: "look" } : asked === "places" ? { open: "places" } : {};
    BK.sure = asked === "new" ? "new" : "";
    drawn = () => render(<div class="set-page pushed" data-page="devices"><BackupSettings close={() => {}} /></div>, app);
  } else {
    moving = ARRIVE[scene]!;
    await move.look();
    MV.ask = scene === "from" || scene === "picked" || scene === "bucket" ? { from: true, ...(scene === "picked" ? { picked: places[1]! } : scene === "bucket" ? { picked: "bucket" as const } : {}) } : {};
    MV.picked = MV.ask.picked;
    drawn = () => render(<MovePage />, app);
  }
  MV.tried = "";
  MV.damaged.clear();
  drawn();
  await frames();
  const buttons = [...app.querySelectorAll<HTMLButtonElement>(".mv-acts button")];
  if (scene === "found_gap_whole") app.querySelector<HTMLButtonElement>(".mv-gap button")!.click();
  if (scene === "found_gap_all") buttons[1]!.click();
  if (scene === "received_gap_several" || scene === "arrived_gap" || scene.endsWith("ed_older")) app.querySelectorAll<HTMLButtonElement>(".bkp-which").forEach((b) => b.click());
  await frames(); // laid out, so the font parts it needs are asked for
  await document.fonts.ready;
  await frames();
}

const rows = (e: Element) => {
  const r = document.createRange(), by: Record<number, number> = {};
  r.selectNodeContents(e);
  for (const q of r.getClientRects()) if (q.width) by[Math.round(q.top)] = (by[Math.round(q.top)] ?? 0) + q.width;
  return Object.values(by);
};
function measure() {
  const bad: string[] = [];
  const col = app.querySelector(".bkp-set, .mv-col")!.getBoundingClientRect();
  for (const e of app.querySelectorAll<HTMLElement>(".bkp-set *, .mv-col *")) {
    const r = e.getBoundingClientRect(), words = (e.textContent ?? "").replace(/[\u2060\u200b]/g, "").slice(0, 60);
    if (!r.width || e.closest(".sr-only")) continue;
    if (r.right > col.right + 1.5 || r.left < col.left - 14) bad.push(`past the column: ${e.className || e.tagName} ${words}`);
    if (e.matches("code, b, .lbl, h1, h2, p") && getComputedStyle(e).display !== "inline" && e.scrollWidth > e.clientWidth + 1) bad.push(`cut: ${words}`);
    if (e.matches(".otc code") && rows(e).length > 1) bad.push(`on two lines: ${words}`);
    if (e.matches("h1, h2, p:not(.mv-line), .grow > b, .grow > small, .lbl")) {
      const l = rows(e);
      if (l.length > 1 && l.at(-1)! < 1.5 * parseFloat(getComputedStyle(e).fontSize)) bad.push(`one character alone: ${words}`);
    }
    // Where a finger lands on it: a small button's own press reaches past what is drawn.
    if (e.matches("button, input, a.btn") && matchMedia("(pointer: coarse)").matches) {
      e.scrollIntoView({ block: "center" });
      const q = e.getBoundingClientRect(), mid = q.top + q.height / 2;
      // A switch is pressed anywhere on its row, which is its label.
      const on: Element = (e.matches("[role=switch]") && e.closest("label")) || e;
      const hit = (y: number) => on.contains(document.elementFromPoint(q.left + q.width / 2, y));
      if (!hit(mid - 21) || !hit(mid + 21)) bad.push(`under 44 px to press (${Math.round(q.height)}): ${words}`);
    }
  }
  // A list that scrolls ends inside a row, under its first line of words, never through one.
  for (const e of app.querySelectorAll<HTMLElement>(".mv-copies.all > div")) {
    e.scrollTop = 0;
    const end = e.getBoundingClientRect().bottom;
    if (e.scrollHeight <= e.clientHeight) bad.push("the list doesn't scroll");
    for (const x of e.querySelectorAll("b, small")) {
      const r = x.getBoundingClientRect();
      if (r.top < end - 2 && r.bottom > end + 2) bad.push(`the list ends through: ${x.textContent}`);
    }
    for (const x of e.querySelectorAll(".select-row")) if (x.scrollHeight > x.clientHeight + 1) bad.push(`a row too full: ${x.textContent}`);
  }
  // The row that is being made keeps the air of the others, over its words and under its bar.
  for (const e of app.querySelectorAll<HTMLElement>(".bkp-now.going")) {
    const r = e.getBoundingClientRect(), under = r.bottom - e.querySelector(".mv-bar")!.getBoundingClientRect().bottom, over = e.querySelector("b")!.getBoundingClientRect().top - r.top;
    if (under < 11 || over < 11) bad.push(`the bar's row is tight: ${over} over, ${under} under`);
  }
  const y = (s: string) => ((e) => (e ? Math.round(e.getBoundingClientRect().top - app.getBoundingClientRect().top) : null))(app.querySelector(s));
  return { bad, w: innerWidth, y: { title: y("h1, h2"), card: y(".bkp-card"), row: y(".bkp-now"), acts: y(".bkp-acts"), bar: y(".mv-bar") }, fonts: [...document.fonts].filter((f) => f.status === "loaded").length };
}
Object.assign(window, { show, measure });
