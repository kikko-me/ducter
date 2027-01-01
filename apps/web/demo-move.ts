// D1211: a demo Ducter whose `/move` stands wherever the scene says (packages/protocol/src/arrive.ts), for
// drawing the arrival page and the Move screen before (and without) two real computers. A real demo core
// behind a small front that answers /move itself; the happy flow walks by timer, with the port going quiet
// for a moment while it "starts", as the real one does.
//   DUCTER_PORT=7797 DEMO_LANG=zh DEMO_MOVE=choose bun apps/web/demo-move.ts
// DEMO_MOVE: a scene below. DEMO_STEP_MS: how long each step takes (default 1500). DEMO_STILL=1: nothing walks.
// While it runs, `/move/demo?scene=<name>` goes to another scene; `/move/demo` lists them. With ?still=1 it stays.
//   The code that works from the old computer is any; ZZZZ-ZZZZ-ZZZZ is a wrong one. A passphrase "wrong" is wrong.
// Backups (D1212): DEMO_BACKUP and `/backup/demo` (demo-backup.ts); `looking`, `found` and `found_one` here.
import { startCore, stubRunner } from "./demo-core.ts";
import { noOo } from "./demo-oo.ts";
import { backupDemo, offers, placeOf } from "./demo-backup.ts";
import type { BackupPlace, Left, Missing } from "@ducter/protocol/src/backup.ts";
import { MOVE_PATH, type Arriving, type Leaving, type MoveBroke, type MoveVerb, type MoveView } from "@ducter/protocol/src/arrive.ts";

const zh = (process.env.DEMO_LANG ?? "zh") === "zh";
const step = Number(process.env.DEMO_STEP_MS ?? 1500);
let still = process.env.DEMO_STILL === "1";
const GB = 1024 ** 3;
const from = zh ? "小雨的 MacBook Air" : "Ada's MacBook Air";
const asOf = new Date(Date.now() - 40_000).toISOString();
const copies = [
  { name: "ducter-2026-12-27.ducter", bytes: 1.31 * GB, at: "2026-12-27T21:04:00.000Z" },
  { name: "ducter-2026-12-20.ducter", bytes: 1.24 * GB, at: "2026-12-20T21:04:00.000Z" },
];
const redo = [
  { id: "claude-code", name: "Claude Code" },
  { id: "codex", name: "Codex" },
  { id: "github", name: "GitHub" },
];
const running = zh ? ["修 compaction 偶发失败的测试", "把 fix-ci 分支跟上 main"] : ["Fix the flaky compaction test", "Bring fix-ci up to date with main"];
const SIZE = Math.round(1.31 * GB);
const NEW = "http://192.168.1.20:7777";
const CODES = ["K7PM-3XQD-R9TW", "B4HN-W8CE-6JYA", "Q2VX-T5GK-M3RD"];
let codeAt = 0;
let address = NEW;
const waiting = (): Arriving => ({ at: "waiting", address, code: CODES[codeAt % CODES.length]!, until: new Date(Date.now() + 10 * 60_000).toISOString() });
const choose = (fresh?: boolean): Arriving => ({ at: "choose", copies, places: offers(zh), ...(fresh ? { fresh } : {}) });
const place = placeOf({ offer: "gd-1" }, zh);
const days = Array.from({ length: 14 }, (_, i) => (i < 7 ? i : i < 11 ? (i - 5) * 7 : (i - 9) * 31)).map((d, i) => ({ id: `m/${String(300 - i).padStart(8, "0")}-demo`, at: new Date(Date.now() - (d * 24 + 5) * 3_600_000).toISOString(), entries: 48_213 - d * 260, bytes: Math.round((1.31 - d * 0.004) * GB) }));
const found = (n = days.length): Arriving => ({ at: "found", place, from, backups: days.slice(0, n) });
/** The same drive has more folders this passphrase opens: another computer's, and an older one of this computer. */
const others = [
  { place: { ...place, at: `${place.at} 2` }, from: "studio-server", backups: days.slice(2, 9).map((d) => ({ ...d, id: `${d.id}#1` })) },
  { place: { ...place, at: `${place.at} 3` }, from, backups: days.slice(12).map((d) => ({ ...d, id: `${d.id}#2` })) },
];
const received = (copy?: boolean, left: Left = { whole: true }): Arriving => ({ at: "received", from, asOf, entries: 48_213, ...(copy ? { copy } : {}), ...left });
const gone = (taken: boolean): Leaving => ({ at: "gone", address, taken, since: new Date().toISOString(), ...(taken ? {} : { code: "H6TR-9WMX-C4PN-E8KD" }) });
const broke = (why: MoveBroke, at?: BackupPlace): NonNullable<MoveView["broke"]> => ({
  why,
  ...(why === "no_space" ? { need: SIZE * 2, free: 0.4 * GB } : {}),
  ...(why === "older" ? { version: "0.1.310" } : {}),
  ...(why === "unreachable" || why === "other_runs" || why === "not_home_network" ? { address: why === "not_home_network" ? "http://203.0.113.9:7777" : address } : {}),
  ...(at ? { place: at } : {}),
  ...(why === "tasks_lent" ? { tasks: running.slice(0, 1) } : {}),
});

const BACKUP_WHYS: MoveBroke[] = ["not_there", "key_refused", "no_bucket", "region", "full", "clock", "not_allowed", "newer", "nothing", "bad_place"];
/** The latest was tried and is damaged, as the door says it. */
const firstDamaged = (a: Arriving): Arriving => (a.at === "found" ? { ...a, backups: a.backups.map((x, i) => (i ? x : { ...x, damaged: true as const })) } : a);
/** The latest is without three files; the one before has them. */
const lessOf = (a: Arriving): Arriving => (a.at === "found" ? { ...a, backups: a.backups.map((x, i) => (i ? x : { ...x, without: 3 })) } : a);
/** The newest `to` of them are without `n` entries; the one before has them all. */
const gapOf = (n: number, to: number, a = found(), files = 0): Arriving => (a.at === "found" ? { ...a, backups: a.backups.map((x, i) => (i < to ? { ...x, missing: n, ...(files ? { without: files } : {}) } : x)) } : a);
const at = (daysAgo: number, h: number, m: number) => new Date(new Date().setHours(h, m, 0, 0) - daysAgo * 86_400_000).toISOString();
const lost = (missing: Missing[], more: object = {}): Arriving => ({ ...received(true, {}), asOf: days[0]!.at, missing, ...more }) as Arriving;
const oneDay = { entries: 412, from: at(4, 9, 10), to: at(4, 14, 32) };
const LEFT = { without: { n: 5, some: ["media/2026-10/beach.jpg", "media/2026-10/dinner.mov", "saved/logins.json"] } };
const WHYS: MoveBroke[] = ["wrong_code", "unreachable", "broke_off", "damaged", "no_space", "older", "expired", "passphrase", "not_home_network", "other_runs", "tasks_lent", "failed"];
const OLDER = { n: 2, some: [{ path: "media/2026-12/thesis.md", at: at(6, 3, 12) }, { path: "apps/trip/trip.db", torn: true as const }] };
/** Every scene. `<side>_<why>`: the state a broken try goes back to, with its `broke`. */
const SCENES: Record<string, () => MoveView> = {
  choose: () => ({ arriving: choose() }),
  choose_no_copies: () => ({ arriving: { at: "choose", copies: [] } }),
  fresh: () => ({ arriving: choose(true) }),
  waiting: () => ({ arriving: waiting() }),
  looking: () => ({ arriving: { at: "looking", place } }),
  looking_asks: () => ({ arriving: { at: "looking", place, asks: true } }),
  file_older: () => ({ arriving: choose(), broke: broke("older") }),
  look_passphrase: () => ({ arriving: choose(), broke: broke("passphrase", place) }),
  found: () => ({ arriving: found() }),
  found_one: () => ({ arriving: found(1) }),
  found_damaged: () => ({ arriving: firstDamaged(found()), broke: broke("damaged") }),
  found_less: () => ({ arriving: lessOf(found()) }),
  found_one_less: () => ({ arriving: lessOf(found(1)) }),
  found_unread: () => ({ arriving: { ...found(), unread: new Date(Date.now() - 3 * 3_600_000).toISOString() } as Arriving }),
  found_more: () => ({ arriving: { ...found(), more: others } as Arriving }),
  found_more_damaged: () => ({ arriving: { ...firstDamaged(found()), more: others } as Arriving, broke: broke("damaged") }),
  found_no_space: () => ({ arriving: found(), broke: broke("no_space") }),
  received_less: () => ({ arriving: received(true, { without: { n: 5, some: ["media/2026-10/beach.jpg", "media/2026-10/dinner.mov", "saved/logins.json"] } }) }),
  moved_less: () => ({ arriving: received(false, { without: { n: 3, some: ["media/2026-10/beach.jpg", "media/2026-10/dinner.mov", "saved/logins.json"] } }) }),
  found_older: () => ({ arriving: { ...found(), backups: days.map((d, i) => (i > 1 ? d : { ...d, older: 2 })) } as Arriving }),
  received_older: () => ({ arriving: received(true, { older: OLDER }) }),
  arrived_back_older: () => ({ arriving: { at: "arrived", from, entries: 48_213, asOf: days[0]!.at, redo, copy: true, older: OLDER } }),
  received_less_one: () => ({ arriving: received(true, { without: { n: 1, some: ["media/2026-10/beach.jpg"] } }) }),
  found_gap: () => ({ arriving: gapOf(412, 4) }),
  found_gap_one: () => ({ arriving: gapOf(1, 2) }),
  found_gap_every: () => ({ arriving: gapOf(412, 99) }),
  found_gap_files: () => ({ arriving: gapOf(1204, 3, found(), 3) }),
  received_gap: () => ({ arriving: lost([oneDay]) }),
  received_gap_one: () => ({ arriving: lost([{ entries: 1, from: at(4, 9, 10), to: at(4, 9, 12) }]) }),
  received_gap_days: () => ({ arriving: lost([{ entries: 1204, from: at(9, 21, 40), to: at(7, 8, 5) }]) }),
  received_gap_first: () => ({ arriving: lost([{ entries: 412, to: at(60, 9, 10) }]) }),
  received_gap_several: () => ({ arriving: lost([{ entries: 96, to: at(60, 9, 10) }, { entries: 1204, from: at(9, 21, 40), to: at(7, 8, 5) }, oneDay]) }),
  received_gap_undated: () => ({ arriving: lost([{ entries: 412, to: "" }]) }),
  received_gap_files: () => ({ arriving: lost([oneDay], { without: { n: 3, some: ["media/2026-10/beach.jpg", "media/2026-10/dinner.mov", "saved/logins.json"] } }) }),
  receiving_copy: () => ({ arriving: { at: "receiving", got: Math.round(SIZE * 0.42), size: SIZE, copy: true, asOf: days[0]!.at } }),
  ...Object.fromEntries(BACKUP_WHYS.map((w) => [`new_${w}`, () => ({ arriving: choose(), broke: broke(w, place) })])),
  connected: () => ({ arriving: { at: "connected" } }),
  receiving: () => ({ arriving: { at: "receiving", got: Math.round(SIZE * 0.42), size: SIZE } }),
  checking: () => ({ arriving: { at: "checking" } }),
  received: () => ({ arriving: received() }),
  received_copy: () => ({ arriving: received(true) }),
  starting: () => ({ arriving: { at: "starting" } }),
  arrived: () => ({ arriving: { at: "arrived", from, entries: 48_213, asOf: days[0]!.at, redo, whole: true } }),
  arrived_less: () => ({ arriving: { at: "arrived", from, entries: 48_213, asOf: days[0]!.at, redo, ...LEFT } }),
  arrived_back: () => ({ arriving: { at: "arrived", from, entries: 48_213, asOf: days[0]!.at, redo, copy: true, whole: true } }),
  arrived_back_phone: () => ({ arriving: { at: "arrived", from, entries: 48_213, asOf: days[0]!.at, redo, copy: true, whole: true, phone: "https://home.example.com" } }),
  arrived_back_less: () => ({ arriving: { at: "arrived", from, entries: 48_213, asOf: days[0]!.at, redo, copy: true, ...LEFT } }),
  arrived_back_gap: () => ({ arriving: { at: "arrived", from, entries: 48_213, asOf: days[0]!.at, redo: [], copy: true, missing: [oneDay] } }),
  idle: () => ({ leaving: { at: "idle" } }),
  finishing: () => ({ leaving: { at: "finishing", running } }),
  packing: () => ({ leaving: { at: "packing" } }),
  sending: () => ({ leaving: { at: "sending", sent: Math.round(SIZE * 0.42), size: SIZE } }),
  old_checking: () => ({ leaving: { at: "checking" } }),
  held: () => ({ leaving: { at: "held" } }),
  gone_waiting: () => ({ leaving: gone(false) }),
  gone: () => ({ leaving: gone(true) }),
  ...Object.fromEntries(WHYS.map((w) => [`new_${w}`, () => ({ arriving: w === "passphrase" ? choose() : w === "other_runs" ? received(true) : waiting(), broke: broke(w) })])),
  ...Object.fromEntries(WHYS.map((w) => [`old_${w}`, () => ({ leaving: { at: w === "broke_off" || w === "damaged" || w === "failed" ? "held" : w === "other_runs" ? "gone" : "idle", ...(w === "other_runs" ? gone(true) : {}) } as Leaving, broke: broke(w) })])),
};

const first = process.env.DEMO_MOVE ?? "choose";
if (!SCENES[first]) throw new Error(`DEMO_MOVE is one of: ${Object.keys(SCENES).join(", ")}`);
let view: MoveView = SCENES[first]!();
let quiet = false;
let run = 0;
const to = (v: MoveView) => void (view = v);
/** One walk at a time: a verb or another scene ends the one under way. */
function walk(...steps: (() => void | Promise<void>)[]): void {
  const mine = ++run;
  if (still) return;
  void (async () => {
    for (const s of steps) {
      await Bun.sleep(step);
      if (mine !== run) return;
      await s();
      if (mine !== run) return;
    }
  })();
}
const bytes = (put: (n: number) => void) => async () => {
  const mine = run;
  for (let i = 0; i <= 30 && mine === run; i++, await Bun.sleep(step / 6)) put(Math.round((SIZE * i) / 30));
};
const start = [
  () => (to({ arriving: { at: "starting" } }), void (quiet = true)),
  () => (void (quiet = false), to(SCENES.arrived!())),
];
const receiveWalk = [
  () => to({ arriving: { at: "connected" } }),
  bytes((got) => to({ arriving: { at: "receiving", got, size: SIZE } })),
  () => to({ arriving: { at: "checking" } }),
  () => to({ arriving: received() }),
  ...start,
];
const goWalk = [
  () => to({ leaving: { at: "packing" } }),
  bytes((sent) => to({ leaving: { at: "sending", sent, size: SIZE } })),
  () => to({ leaving: { at: "checking" } }),
  () => to({ leaving: gone(false) }),
  () => to({ leaving: gone(true) }),
];

function verb(v: MoveVerb): void {
  switch (v.do) {
    case "fresh":
      return to({ arriving: choose(true) }), walk();
    case "choose":
      return to({ arriving: choose() }), walk();
    case "wait":
      address = v.address || address;
      codeAt++;
      return to({ arriving: waiting() }), walk(() => {}, ...receiveWalk);
    case "copy":
      if (v.passphrase === "wrong") return to({ arriving: choose(), broke: broke("passphrase") });
      return to({ arriving: { at: "checking" } }), walk(() => to({ arriving: received(true) }));
    case "look":
      if (v.passphrase === "wrong") return to({ arriving: { at: "looking", place: placeOf(v.place, zh) } }), walk(() => to({ arriving: choose(), broke: broke("passphrase", placeOf(v.place, zh)) }));
      return to({ arriving: { at: "looking", place: placeOf(v.place, zh) } }), walk(() => to({ arriving: found() }));
    case "bring": {
      const asOf = days.find((d) => d.id === v.id)?.at ?? days[0]!.at;
      to({ arriving: { at: "receiving", got: 0, size: SIZE, copy: true, asOf } });
      return walk(bytes((got) => to({ arriving: { at: "receiving", got, size: SIZE, copy: true, asOf } })), () => to({ arriving: { at: "checking", copy: true, asOf } }), () => to({ arriving: { ...received(true), asOf } as Arriving }));
    }
    case "let_in":
      if (/^Z+/i.test(v.code)) return to({ ...view, broke: broke("wrong_code") });
      return to({ arriving: { at: "starting" } }), walk(...start);
    case "close":
      return to({ arriving: undefined, leaving: { at: "idle" } }), walk();
    case "go":
      if (/^Z+/i.test(v.code)) return to({ leaving: { at: "idle" }, broke: broke("wrong_code") });
      address = v.address || address;
      return to({ leaving: { at: "finishing", running } }), walk(() => {}, ...goWalk);
    case "go_now":
      return walk(...goWalk);
    case "stay":
      return to({ leaving: { at: "idle" } }), walk();
    case "other_gone":
      if (view.arriving) return to({ arriving: { at: "starting" } }), walk(...start);
      return to({ leaving: { at: "idle" } }), walk();
  }
}

const port = Number(process.env.DUCTER_PORT ?? 7797);
const behind = Number(process.env.DEMO_CORE_PORT ?? port + 1000);
const core = startCore({ ooSource: noOo, port: behind, persona: { id: "default", name: "Ducter", identity: "" }, hostname: "127.0.0.1" });
core.setRunner(stubRunner(core));
core.settings.set({ language: zh ? "zh" : "en" } as never);
core.setPartner({ onTrigger() {} });

const backup = backupDemo({ zh, step, still: () => still, ...(process.env.DEMO_BACKUP ? { first: process.env.DEMO_BACKUP } : {}) });

type Pipe = { to?: WebSocket; held: (string | Uint8Array)[]; path: string };
Bun.serve<Pipe>({
  hostname: process.env.DUCTER_HOST || "127.0.0.1",
  port,
  async fetch(req, srv) {
    const url = new URL(req.url);
    if (url.pathname === "/move/demo") {
      const scene = url.searchParams.get("scene");
      if (scene && !SCENES[scene]) return new Response("no such scene\n", { status: 404 });
      if (scene) {
        run++;
        quiet = false;
        still = url.searchParams.get("still") === "1" || process.env.DEMO_STILL === "1";
        to(SCENES[scene]!());
      }
      return Response.json({ scenes: Object.keys(SCENES), view });
    }
    if (quiet) return new Response("starting\n", { status: 503, headers: { "retry-after": "1" } });
    const b = await backup(req, url);
    if (b) return b;
    if (url.pathname === MOVE_PATH) {
      if (req.method === "POST") {
        // What broke belongs to the last try: the next verb starts clean.
        view = { ...view, broke: undefined };
        verb((await req.json()) as MoveVerb);
      }
      return Response.json(view, { headers: { "cache-control": "no-store" } });
    }
    if (req.headers.get("upgrade")?.toLowerCase() === "websocket") return srv.upgrade(req, { data: { held: [], path: url.pathname + url.search } }) ? undefined : new Response("no", { status: 400 });
    const headers = new Headers(req.headers);
    headers.set("host", `127.0.0.1:${behind}`);
    if (headers.has("origin")) headers.set("origin", `http://127.0.0.1:${behind}`);
    headers.delete("accept-encoding");
    return fetch(`http://127.0.0.1:${behind}${url.pathname}${url.search}`, { method: req.method, headers, body: req.body, redirect: "manual" });
  },
  websocket: {
    open(w) {
      const u = new WebSocket(`ws://127.0.0.1:${behind}${w.data.path}`);
      u.binaryType = "arraybuffer";
      w.data.to = u;
      u.onopen = () => (w.data.held.forEach((m) => u.send(m)), (w.data.held = []));
      u.onmessage = (m) => void w.send(m.data as string);
      u.onclose = () => w.close();
    },
    message(w, m) {
      if (w.data.to?.readyState === WebSocket.OPEN) w.data.to.send(m);
      else w.data.held.push(m);
    },
    close: (w) => w.data.to?.close(),
  },
});
console.log(`[demo] /move is at "${first}" on http://127.0.0.1:${port}/app (scenes: /move/demo)`);
process.on("SIGINT", async () => {
  await core.stop();
  process.exit(0);
});
