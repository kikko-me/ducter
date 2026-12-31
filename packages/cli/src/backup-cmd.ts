// D1212 (design/backup.md): `ducter backup`, for a server, a container, or a hand that is in a terminal anyway.
//   ducter backup                      where backups stand, and the places this computer has
//   ducter backup to <place>           Google Drive, a disk by its name, a folder's path; or <address> <bucket>, and its region when the store doesn't say it
//   ducter backup now | passphrase | stop
//   ducter backup again                what a restore couldn't read, once more
//   ducter backup forget               what is here again and was forgotten once
//   ducter backup restore <place>      the latest one, or --at 2026-12-01
//   ducter backup open [<place>]       one of them as a folder to look into; from another computer, with the place
//   ducter backup job                  (hidden) one job of a running Ducter, in a process of its own (backup-job.ts)
// A Ducter that runs here is asked through its own door, as a page would; with none running the same jobs are
// started from here. Keys and passphrases come typed, or as lines on stdin: never as an argument.
import { existsSync, writeSync } from "node:fs";
import { join, resolve } from "node:path";
import { BACKUP_PATH, type BackupPlace, type BackupVerb, type BackupView, type BackupWhy, type Going, type Late, type Left, type Missing, type PlaceOffer, type PlacePick, type Some } from "@ducter/protocol/src/backup.ts";
import { localHeaders } from "@ducter/protocol/src/local-key.ts";
import type { BackupDay, MoveView } from "@ducter/protocol/src/arrive.ts";
import type { FoundAt } from "@ducter/core/src/backup-back.ts";
import { offersOf, pickOf } from "@ducter/core/src/backup-door.ts";
import { type EngineOpts, confirmLock, flawsOf, forgetHere, handOver, isShut, leftHere, readConfig, readNext, readStatus, stopBackups } from "@ducter/core/src/backup-home.ts";
import { readUp, type Standing, standing } from "@ducter/core/src/backup-up.ts";
import { jobStarter, serveJob, type StartJob } from "@ducter/core/src/backup-job.ts";
import { thisComputer } from "@ducter/core/src/this-computer.ts";
import type { PlacesInput } from "@ducter/core/src/backup-places.ts";
import { leftView, settleAgain } from "@ducter/core/src/left-out.ts";
import { openLog } from "@ducter/core/src/log.ts";
import { dropReceived, incomingStand, sweepLeftComing, isNewHome, moveStand } from "@ducter/core/src/move-state.ts";
import type { MsgKey, T } from "./i18n.ts";
import { askDoor } from "./move-host.ts";
import { human, isHome, readHidden } from "./move.ts";

export interface BackupCtx {
  t: T;
  lang?: string;
  dataDir: string;
  port: number;
  json: boolean;
  rest: string[];
  /** How this program is started again. */
  self: string[];
  /** restore --at <day>. */
  at?: string;
  /** to … --new-passphrase: a key of its own, for when somebody else may have the one there is. */
  fresh?: boolean;
  /** Whether a Ducter answers on the port and it is this folder's. */
  running(): Promise<boolean>;
  /** The one question after a restore, and the start (`ducter move --other-is-gone`). */
  start(): Promise<number | "running">;
  /** restore --other-is-gone. */
  otherGone?: boolean;
  /** restore --discard: the copy that waits here goes. */
  discard?: boolean;
  redo?: EngineOpts["redo"];
  /** Test seams. */
  print?: (s: string) => void;
  stdin?: () => Promise<string>;
  tty?: boolean;
  places?: Omit<PlacesInput, "dataDir">;
  job?: StartJob;
}

const WHYS = new Set<BackupWhy>(["unreachable", "not_there", "key_refused", "no_access", "read_only", "no_bucket", "region", "full", "clock", "clock_here", "too_many_keys", "not_allowed", "another", "newer", "passphrase", "nothing", "damaged", "bad_place", "key_gone", "key_shut", "settings_shut", "no_space", "not_up", "failed"]);
export const whyWords = (why: string, place: string, t: T) => t(`backup.why.${WHYS.has(why as BackupWhy) ? why : "failed"}` as MsgKey, { place });

/** The key for one of them, or for more. */
const some = <K extends string>(key: K, n: number) => (n === 1 ? `${key}.one` : key) as K | `${K}.one`;
/** When a stretch was, in the screens' words (the web's stretchWhen): the day once, one moment as around it. */
const whenOf = (m: Missing, t: T) => {
  const from = m.from ? local(m.from) : "", to = m.to ? local(m.to) : "";
  if (!to) return from && t("backup.restore.missing.near", { at: from });
  if (!from) return t(m.from ? "backup.restore.missing.near" : "backup.restore.missing.before", { at: to });
  if (from === to) return t("backup.restore.missing.near", { at: from });
  return t(some("backup.restore.missing.span", m.entries), { from, to: from.slice(0, 10) === to.slice(0, 10) ? to.slice(11) : to });
};
/** What couldn't come back: one stretch with its time; several as their sum, then each of them. */
export const lostOf = (all: Missing[], rest: boolean, t: T): string => {
  const n = all.reduce((s, m) => s + m.entries, 0);
  const when = all.length === 1 ? whenOf(all[0]!, t) : "";
  const said = t(some(when ? "backup.restore.missing.when" : "backup.restore.missing", n), { n: String(n), when });
  const each = all.length < 2 ? [] : all.map((m) => `  ${t(some("backup.restore.missing.row", m.entries), { n: String(m.entries), when: whenOf(m, t) || t("backup.restore.missing.some") })}`);
  return [rest ? t("backup.restore.missing.rest", { said }) : said, ...each].join("\n");
};

/** All that isn't here, or not as it should be, by the home's own record. */
export const leftOf = (l: Left, t: T): string[] => {
  const dated = (x: { path: string; at?: string; torn?: true }) => `  ${t(x.torn ? "backup.left.older.torn" : x.at ? "backup.left.older.of" : "backup.left.older.some", { name: nameIn(x.path, t), time: x.at ? local(x.at) : "" })}`;
  const late = (x: Late) => `  ${[t(x.at ? "backup.left.came.one" : "backup.left.came.bare", { name: x.path, time: x.at ? local(x.at) : "" }), ...(x.torn ? [t("backup.left.came.torn")] : []), ...(x.what ? [t(`backup.left.came.${x.what}`)] : [])].join("\n    ")}`;
  const more = (n: number, some: unknown[]) => (n > some.length ? ["  …"] : []);
  return [
    ...(l.without ? [t("backup.flaw.left", { n: String(l.without.n), names: namesOf(l.without, t) })] : []),
    ...(l.older ? [t("backup.left.older", { n: String(l.older.n) }), ...l.older.some.map(dated), ...more(l.older.n, l.older.some)] : []),
    ...(l.missing ? [lostOf(l.missing, false, t)] : []),
    ...(l.damaged ? [t("backup.left.unknown")] : []),
    ...(l.came ? [t("backup.left.came", { n: String(l.came.n) }), ...l.came.some.map(late), ...more(l.came.n, l.came.some)] : []),
  ];
};
/** What the person can do about it. */
const nextOf = (l: Left, place: string | undefined, t: T): string[] => [
  ...(l.ready ? [t("backup.left.ready")] : l.again && place ? [t(l.stuck ? "backup.left.stuck" : "backup.left.again", { place })] : []),
  ...(l.in ?? []).map((x) => t("backup.left.in", { place: x })),
  ...(l.old ?? []).map((x) => t("backup.left.old", { place: x.name, at: /^https?:/.test(x.at) ? `${x.at} ${x.name}` : `"${x.at}"` })),
];

/** Whether the last one has left this computer, where a drive's app has to send it. */
const upOf = (s: Standing, place: string, t: T): string[] =>
  s.up?.at === "up" ? [t("backup.up", { place })] : s.up?.at === "unseen" ? [t("backup.up.unseen", { place })] : s.up ? [t(s.up.files ? "backup.up.here.left" : "backup.up.here", { time: local(s.up.of), n: String(s.up.files ?? ""), place })] : [];

export async function cmdBackup(c: BackupCtx): Promise<number | "running"> {
  const [verb = "status", ...rest] = c.rest;
  if (verb === "job") return serveJob(c.dataDir, c.redo ? { redo: c.redo } : {});
  const { t, dataDir } = c;
  const print = c.print ?? ((s: string) => console.log(s));
  const tty = c.tty ?? Boolean(process.stdout.isTTY && process.stdin.isTTY);
  const fail = (error: string, words: string): number => (print(c.json ? JSON.stringify({ ok: false, error }) : words), 1);
  /** No backups, or it can't be read whether there are. */
  const off = () => (isShut(dataDir) ? fail("settings_shut", t("backup.why.settings_shut")) : fail("off", t("backup.off")));
  const usage = () => (print(t("backup.usage")), 2);
  const startJob = c.job ?? jobStarter(c.self, c.places ? { places: c.places } : {});
  let typed: string[] | undefined;
  /** The next line that was piped in, or typed at the prompt. */
  const line = async (prompt: string, hidden: boolean): Promise<string> => {
    if (!tty || c.stdin) return ((typed ??= (await (c.stdin ?? (() => Bun.stdin.text()))()).split(/\r?\n/)).shift() ?? "").trim();
    if (hidden) return (await readHidden(prompt)).trim();
    const { createInterface } = await import("node:readline/promises");
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      // An input that ends, or Ctrl-C, answers nothing.
      return (await Promise.race([rl.question(prompt), new Promise<never>((_, no) => rl.once("close", () => no(new Error("no answer"))))])).trim();
    } finally {
      rl.close();
    }
  };
  let shown = "";
  const progress = (g: Going | undefined, last = false) => {
    if (!tty || c.json) return;
    if (g && g.size > 0) process.stdout.write(`\r\x1b[K${(shown = t("backup.going", { done: human(g.done), size: human(g.size) }))}`);
    if (last && shown) process.stdout.write("\r\x1b[K"), (shown = "");
  };
  const place = (words: string[]) => findPick(words, c, line);
  /** Did it get to whoever asked? A line that broke meanwhile (ssh) takes nothing any more. */
  const gave = (words: string): boolean => {
    if (c.print) return c.print(words), true;
    try {
      const b = Buffer.from(`${words}\n`);
      for (let at = 0; at < b.length; )
        try {
          at += writeSync(1, b, at);
        } catch (e) {
          if ((e as { code?: string }).code !== "EAGAIN") throw e;
          Bun.sleepSync(5); // whoever reads it is slow
        }
      return true;
    } catch {
      return false;
    }
  };
  /** A person says they have it; a program has it once it was handed over. Anything else leaves it unconfirmed, and the one before goes on opening everything. */
  const has = async (given: boolean): Promise<boolean> => given && (handOver(dataDir), true) && (!tty || c.json || (await line(t("backup.passphrase.written"), false).then((x) => x !== undefined, () => false)));

  // ---------- back ----------

  sweepLeftComing(dataDir); // what a restore that was killed left half made; one that is being made isn't touched
  const lacks = (b: BackupDay) => [b.without && t(some("backup.restore.lacks.files", b.without), { n: String(b.without) }), b.older && t(some("backup.restore.lacks.older", b.older), { n: String(b.older) }), b.missing && t(some("backup.restore.lacks.entries", b.missing), { n: String(b.missing) })].map((x) => (x ? `  ${x}` : "")).join("");
  const chosen = async (all: BackupDay[], from: string): Promise<BackupDay | undefined> => {
    if (c.at) return all.find((b) => local(b.at).startsWith(c.at!)); // the day as it was here, which is how each is shown
    if (!tty || c.json || all.length < 2) return all[0];
    print(t("backup.restore.found", { computer: from }));
    all.forEach((b, i) => print(`  ${i + 1}  ${local(b.at)}  ${human(b.bytes)}${lacks(b)}`));
    const n = await line(t("backup.restore.which"), false);
    return n ? all[Number(n) - 1] : all[0];
  };
  /** Several folders there: whose is meant, only the person knows. */
  const whichOf = async <F extends { from: string; backups: BackupDay[] }>(all: F[], at: (f: F) => string): Promise<F | undefined> => {
    if (all.length < 2) return all[0];
    const said = all.map((f, i) => `  ${i + 1}  ${t("backup.restore.folder", { computer: f.from, time: local(f.backups[0]!.at), at: at(f) })}`);
    if (tty && !c.json) {
      print([t("backup.restore.folders"), ...said].join("\n"));
      const n = await line(t("backup.restore.which"), false);
      return n ? all[Number(n) - 1] : all[0];
    }
    if (!c.json) print([t("backup.restore.folders"), ...said, t("backup.restore.byPath")].join("\n"));
    return all[0];
  };
  const newer = (unread: string | undefined) => unread && !c.json && print(t("backup.restore.unread", { time: local(unread) }));
  if (verb === "open") {
    const pick = rest.length ? await place(rest) : undefined;
    if (rest.length && !pick) return fail("bad_place", t("backup.noPlace", { place: rest.join(" ") }));
    if (!pick && !isHome(dataDir)) return fail("no_home", t("move.noHome", { dir: dataDir }));
    let name = "";
    let from: { at: FoundAt; passphrase: string } | undefined;
    let there: { from: string; backups: BackupDay[] };
    if (pick) {
      name = nameOf(pick, rest);
      const passphrase = await line(t("backup.passphrase.ask"), true);
      if (!passphrase) return fail("passphrase", t("backup.passphrase.none"));
      const r = await startJob(dataDir, { do: "look", pick, passphrase }, () => {}).end;
      if (!r?.ok) return fail(r?.why ?? "failed", whyWords(r?.why ?? "failed", name, t));
      const one = await whichOf([r, ...(r.more ?? [])], (f) => f.at.place.at);
      if (!one) return usage();
      newer(one.unread);
      from = { at: one.at, passphrase };
      there = one;
    } else {
      const on = readConfig(dataDir)?.on;
      if (!on) return off();
      name = on.place.name;
      const r = await startJob(dataDir, { do: "days" }, () => {}).end;
      if (!r?.ok) return fail(r?.why ?? "failed", whyWords(r?.why ?? "failed", name, t));
      there = { from: thisComputer(), backups: r.backups };
    }
    if (!there.backups.length) return fail("nothing", whyWords("nothing", name, t));
    const day = await chosen(there.backups, there.from);
    if (!day) return fail("no_such_day", t("backup.restore.noDay", { days: there.backups.map((b) => local(b.at)).join("\n  ") }));
    const o = await startJob(dataDir, { do: "open", id: day.id, lang: c.lang ?? "en", ...(from ? { from } : {}) }, (s) => progress(s)).end;
    progress(undefined, true);
    if (o?.ok) {
      print(c.json ? JSON.stringify({ ok: true, folder: o.at, at: o.of, ...(o.without ? { without: o.without } : {}), ...(o.older ? { older: o.older } : {}), ...(o.shut ? { shut: o.shut } : {}), ...(o.missing ? { missing: o.missing } : {}) }) : t("backup.open.done", { time: local(o.of), dir: o.at }));
      if (!c.json && o.without) print(t("backup.open.without", { n: String(o.without.n), names: namesOf(o.without, t) }));
      if (!c.json && o.older) print(t("backup.open.older", { n: String(o.older.n), names: namesOf(o.older, t) }));
      if (!c.json && o.shut) print(t(some("backup.open.shut", o.shut.n), { n: String(o.shut.n) }));
      if (!c.json && o.missing) print(t(some("backup.restore.missing", o.missing), { n: String(o.missing) }));
      return 0;
    }
    return o?.why === "no_space" ? fail("no_space", t("backup.restore.noSpace", { size: human(o.need ?? 0), free: human(o.free ?? 0) })) : fail(o?.why ?? "failed", whyWords(o?.why ?? "failed", name, t));
  }
  if (verb === "restore") {
    if (c.discard) {
      if (rest.length) return usage();
      if (incomingStand(dataDir) !== "received") return fail("nothing", t("backup.restore.nothing"));
      if (await c.running()) await askDoor(c.port, { do: "choose" });
      else dropReceived(dataDir);
      if (incomingStand(dataDir)) return fail("failed", t("backup.noAnswer"));
      print(c.json ? JSON.stringify({ ok: true }) : t("backup.restore.discarded"));
      return 0;
    }
    if (!rest.length) return usage();
    const waits = incomingStand(dataDir);
    if (waits) return fail(waits, t(waits === "received" ? "backup.restore.waiting" : "backup.restore.arrived"));
    if (moveStand(dataDir) === "held" || (moveStand(dataDir) === "home" && !isNewHome(dataDir))) return fail("not_empty", t("backup.restore.notEmpty", { dir: dataDir }));
    const pick = await place(rest);
    if (!pick) return fail("bad_place", t("backup.noPlace", { place: rest.join(" ") }));
    const passphrase = await line(t("backup.passphrase.ask"), true);
    if (!passphrase) return fail("passphrase", t("backup.passphrase.none"));
    const name = nameOf(pick, rest);
    const ended = async (asOf: string, from: string, left: Left): Promise<number | "running"> => {
      const { whole, without, missing, older } = left;
      progress(undefined, true);
      print(c.json ? JSON.stringify({ ok: true, dataDir, at: asOf, from, ...(without ? { without } : {}), ...(older ? { older } : {}), ...(missing ? { missing } : {}) }) : t(!whole ? "backup.restore.done.less" : "backup.restore.done", { computer: from, time: local(asOf) }));
      if (!c.json) for (const x of missing && !without && !older ? [lostOf(missing, true, t)] : leftOf(left, t)) print(x);
      if (c.otherGone) return c.start();
      if (!c.json) print(t("backup.restore.next"));
      return 0;
    };
    if (!(await c.running())) {
      const r = await startJob(dataDir, { do: "look", pick, passphrase }, () => {}).end;
      if (!r?.ok) return fail(r?.why ?? "failed", whyWords(r?.why ?? "failed", name, t));
      const one = await whichOf([r, ...(r.more ?? [])], (f) => f.at.place.at);
      if (!one) return usage();
      newer(one.unread);
      const day = await chosen(one.backups, one.from);
      if (!day) return fail("no_such_day", t("backup.restore.noDay", { days: one.backups.map((b) => local(b.at)).join("\n  ") }));
      const b = await startJob(dataDir, { do: "bring", at: one.at, passphrase, id: day.id }, (s) => progress(s)).end;
      if (b?.ok) return ended(b.at, one.from, b);
      progress(undefined, true);
      if (b?.why === "no_space") return fail("no_space", t("backup.restore.noSpace", { size: human(b.need ?? 0), free: human(b.free ?? 0) }));
      if (b?.why === "busy") return fail("busy", t("backup.restore.busy"));
      return fail(b?.why ?? "failed", b?.why === "not_empty" ? t("backup.restore.notEmpty", { dir: dataDir }) : whyWords(b?.why ?? "failed", name, t));
    }
    // One runs here with nothing in it yet (a new server, a container): it does the receiving.
    const wait = async (v: MoveView | undefined, while_: string[]): Promise<MoveView | undefined> => {
      for (let quiet = 0; ; await Bun.sleep(300), v = await askDoor(c.port)) {
        const a = v?.arriving;
        if (!v ? ++quiet > 100 : !a || !while_.includes(a.at)) return v;
        if (a?.at === "receiving") progress({ done: a.got, size: a.size });
      }
    };
    const said = (v: MoveView | undefined) => {
      progress(undefined, true);
      const b = v?.broke;
      if (b?.why === "no_space") return fail("no_space", t("backup.restore.noSpace", { size: human(b.need ?? 0), free: human(b.free ?? 0) }));
      return fail(b?.why ?? "failed", whyWords(b?.why ?? "failed", name, t));
    };
    let v = await wait(await askDoor(c.port, { do: "look", place: pick, passphrase }), ["looking"]);
    const found = v?.arriving;
    if (found?.at !== "found") return said(v);
    const one = await whichOf([found, ...(found.more ?? [])], (f) => f.place.at);
    if (!one) return usage();
    newer(one.unread);
    const day = await chosen(one.backups, one.from);
    if (!day) return fail("no_such_day", t("backup.restore.noDay", { days: one.backups.map((b) => local(b.at)).join("\n  ") }));
    v = await wait(await askDoor(c.port, { do: "bring", id: day.id }), ["receiving", "checking"]);
    return v?.arriving?.at === "received" ? ended(day.at, one.from, v.arriving) : said(v);
  }

  // ---------- there ----------

  if (!isHome(dataDir) || moveStand(dataDir) !== "home") return fail("no_home", t("move.noHome", { dir: dataDir }));
  const running = await c.running();
  const door = async (v?: BackupVerb): Promise<BackupView | undefined> => {
    try {
      const r = await fetch(`http://127.0.0.1:${c.port}${BACKUP_PATH}`, { ...(v ? { method: "POST", body: JSON.stringify(v) } : {}), headers: { ...localHeaders(), ...(v ? { "content-type": "application/json" } : {}) }, signal: AbortSignal.timeout(60_000) });
      return r.ok ? ((await r.json()) as BackupView) : undefined;
    } catch {
      return undefined;
    }
  };
  const silent = () => fail("no_answer", t("backup.noAnswer"));
  const passphraseSaid = (at: BackupPlace, passphrase: string | undefined, next?: boolean) => {
    if (c.json) return gave(JSON.stringify({ ok: true, place: at, ...(passphrase ? { passphrase } : {}) }));
    print(t(next ? "backup.next" : "backup.set", { place: at.name, at: at.at }));
    if (at.here || at.unsure) print(t(at.here ? "backup.here" : "backup.here.unsure"));
    return !passphrase || gave([`\n  ${passphrase}\n\n${t("backup.passphrase.keep")}`, ...formerly()].join("\n"));
  };
  /** Where backups went before opens only with what the person had then. */
  const formerly = () => (readConfig(dataDir)?.former ?? []).map(({ place }) => t("backup.former", { place: place.name, at: place.at }));
  /** Not said to be written down: what holds now, and what to do. */
  const unwritten = () => {
    const next = readNext(dataDir);
    if (!next) return t(readConfig(dataDir)?.ways.fresh ? "backup.unwritten.before" : "backup.unwritten");
    return t("backup.unwritten.next", { place: next.place.name });
  };

  switch (verb) {
    case "status": {
      const next = readNext(dataDir);
      const s = readStatus(dataDir);
      const on = readConfig(dataDir)?.on;
      if (!running) await readUp(dataDir).catch(() => {}); // with a Ducter running, it looks
      const now = standing(dataDir, s, readConfig(dataDir), Date.now());
      const trouble = s.trouble ?? now.trouble;
      const going = running ? await door() : undefined;
      const flaws = flawsOf(s, Date.now(), dataDir);
      const lacks = leftHere(dataDir, Date.now());
      const left = () => {
        if (lacks) for (const x of [...leftOf(lacks, t), ...nextOf(lacks, on?.place.name, t)]) print(x);
      };
      const open = Boolean(next || (on && !readConfig(dataDir)!.written));
      const g = going && (going.backup.at === "first" || going.backup.at === "on") ? going.backup.going : undefined;
      if (c.json) {
        print(JSON.stringify({ ok: true, on: Boolean(on), ...(isShut(dataDir) ? { shut: true } : {}), ...(on ? { place: on.place } : {}), ...(open ? { unconfirmed: true } : {}), ...(next ? { next: next.place } : {}), ...((x) => (x ? { former: x.map(({ place: { name, at } }) => ({ name, at })) } : {}))(readConfig(dataDir)?.former), ...(s.aside ? { aside: s.aside } : {}), ...(now.last ? { last: now.last } : {}), ...(now.up ? { up: now.up } : {}), ...(trouble ? { trouble: { why: trouble.why, since: trouble.since } } : {}), ...(g ? { going: g } : {}), ...(flaws ? { flaws } : {}), ...(lacks ? { left: lacks } : {}) }, null, 2));
        return trouble || open || isShut(dataDir) ? 1 : 0;
      }
      if (!on) {
        const shut = isShut(dataDir);
        print(t(shut ? "backup.shut" : "backup.off"));
        left();
        if (next) return print(unwritten()), 1;
        const offers = await offersOf(dataDir, c.places).offers();
        if (offers.length) print(t("backup.offers", { places: offers.map((o) => `  ducter backup to "${o.account ? `${o.name} ${o.account}` : o.name}"`).join("\n") }));
        print(t("backup.how"));
        return shut ? 1 : 0;
      }
      print(t("backup.on", { place: on.place.name, at: on.place.at }));
      if (on.place.here) print(t("backup.here"));
      if (open) print(unwritten());
      if (now.last || now.up?.at !== "here") print(now.last ? t("backup.last", { time: local(now.last.at), sent: human(now.last.sent) }) : t("backup.none")); // a first one that is made and still on its way is said below
      for (const x of upOf(now, on.place.name, t)) print(x);
      if (g) print(t("backup.going", { done: human(g.done), size: human(g.size) }));
      if (trouble) print(t(trouble.why === "not_up" ? "backup.trouble.not_up" : "backup.trouble", { why: whyWords(trouble.why, on.place.name, t), time: local(trouble.since) }));
      if (trouble?.why === "not_up" && now.last) print(t(now.up?.at === "here" && now.up.files ? "backup.up.keeps" : "backup.up.last"));
      if (flaws?.skipped) print(t("backup.flaw.skipped", { n: String(flaws.skipped.n), names: namesOf(flaws.skipped, t) }));
      if (flaws?.lost) print(t("backup.flaw.lost", { n: String(flaws.lost.n), names: namesOf(flaws.lost, t), place: on.place.name }));
      if (flaws?.gone) print(t("backup.flaw.gone", { times: flaws.gone.map(local).join(", "), place: on.place.name }));
      if (flaws?.again) print(t(on.place.kind === "bucket" ? "backup.flaw.again.bucket" : "backup.flaw.again", { n: String((flaws.again.files?.n ?? 0) + (flaws.again.backups?.length ?? 0)), place: on.place.name }));
      if (flaws?.grows && !flaws.kept && !flaws.opens) print(t("backup.flaw.grows", { place: on.place.name }));
      if (flaws?.unread) print(t("backup.flaw.unread", { time: local(flaws.unread), place: on.place.name }));
      left();
      if (flaws?.newer) print(t("backup.flaw.newer", { time: local(flaws.newer.at), of: local(flaws.newer.of), place: on.place.name }));
      if (flaws?.here) print(t(some("backup.flaw.here", flaws.here.n), { n: String(flaws.here.n), days: flaws.here.days.map((x) => local(x).slice(0, 10)).join(", ") }));
      if (flaws?.note) print(t("backup.flaw.note", { place: on.place.name }));
      if (flaws?.kept) print(t(on.place.kind === "drive" ? "backup.flaw.kept.drive" : "backup.flaw.kept", { place: on.place.name }));
      if (flaws?.opens) print(t(on.place.kind === "drive" ? "backup.flaw.opens.drive" : "backup.flaw.opens", { place: on.place.name }));
      for (const x of formerly()) print(x);
      if (s.aside) print(t("backup.aside", { size: human(s.aside), place: on.place.name }));
      if (!running) print(t("backup.notRunning"));
      return trouble || open ? 1 : 0;
    }
    case "to": {
      if (!rest.length) return usage();
      const pick = await place(rest);
      if (!pick) return fail("bad_place", t("backup.noPlace", { place: rest.join(" ") }));
      const name = nameOf(pick, rest);
      const no = (why: BackupWhy) => fail(why, why === "another" ? t("backup.another") : whyWords(why, name, t));
      if (running) {
        let v = await door({ do: "use", place: pick, ...(c.fresh ? { fresh: true } : {}) });
        for (; v?.backup.at === "checking"; v = await door()) await Bun.sleep(300);
        if (!v) return silent();
        if (v.broke) return no(v.broke.why);
        const b = v.backup;
        if (b.at === "off" || b.at === "shut") return no("failed");
        const given = passphraseSaid(b.place, b.at === "passphrase" ? b.passphrase : undefined, b.at === "passphrase" && b.fresh);
        if (b.at === "passphrase" && !(b.passphrase && (await has(given)) && (await door({ do: "written" })))) return fail("unconfirmed", unwritten());
        if (!c.json) print(t("backup.started"));
        return 0;
      }
      const r = await startJob(dataDir, { do: "use", pick, ...(c.fresh ? { fresh: true } : {}) }, () => {}).end;
      if (!r?.ok) return no(r?.why ?? "failed");
      const given = passphraseSaid(r.place, r.passphrase, r.next);
      if (r.passphrase) {
        if (!(await has(given))) return fail("unconfirmed", unwritten());
        if (confirmLock(dataDir)) await startJob(dataDir, { do: "settle" }, () => {}).end;
      }
      if (!c.json) print(t("backup.nowNext"));
      return 0;
    }
    case "passphrase": {
      const at = readNext(dataDir)?.place ?? readConfig(dataDir)?.on?.place;
      if (!at) return off();
      const had = !readNext(dataDir) && Boolean(readStatus(dataDir).last);
      let passphrase: string | undefined;
      let why: BackupWhy = "failed";
      if (running) {
        const v = await door({ do: "new_passphrase" });
        if (!v) return silent();
        if (v.backup.at === "passphrase") passphrase = v.backup.passphrase;
        why = v.broke?.why ?? why;
      } else {
        const r = await startJob(dataDir, { do: "relock" }, () => {}).end;
        if (r?.ok) passphrase = r.passphrase;
        else why = r?.why ?? why;
      }
      if (!passphrase) return fail(why, whyWords(why, at.name, t));
      const given = gave(c.json ? JSON.stringify({ ok: true, passphrase }) : `${t("backup.passphrase.new", { place: at.name })}\n\n  ${passphrase}\n\n${t("backup.passphrase.keep")}${had && at.kind === "drive" ? `\n${t("backup.passphrase.drive", { place: at.name })}` : ""}${formerly().map((x) => `\n${x}`).join("")}`);
      if (!(await has(given))) return fail("unconfirmed", unwritten());
      if (running) return (await door({ do: "written" })) ? 0 : fail("unconfirmed", unwritten());
      if (confirmLock(dataDir)) await startJob(dataDir, { do: "settle" }, () => {}).end;
      return 0;
    }
    case "now": {
      const on = readConfig(dataDir)?.on;
      if (!on) return off();
      const before = readStatus(dataDir);
      if (running) {
        let v = await door({ do: "now" });
        if (!v) return silent();
        // The door answers before it is done; its files say when it is.
        for (let quiet = 0, idle = 0, asked = 1; ; await Bun.sleep(300), v = await door()) {
          const s = readStatus(dataDir);
          if (s.last?.name !== before.last?.name || s.tried !== before.tried) break;
          if (!v && ++quiet > 20) return silent();
          const b = v?.backup;
          if (b?.at !== "first" && b?.at !== "on") continue;
          if (!b.going && b.trouble?.why === "clock_here") return progress(undefined, true), fail("clock_here", whyWords("clock_here", on.place.name, t));
          progress(b.going);
          // Asked while the one before was made already and still read back, nothing began: asked again once that is through.
          if (b.going) idle = 0;
          else if (++idle > 5) {
            if (asked++ > 3) return progress(undefined, true), fail("busy", t("backup.busy"));
            idle = 0;
            await door({ do: "now" });
          }
        }
      } else {
        const r = await startJob(dataDir, { do: "run", sure: true }, (s) => progress(s)).end;
        if (r && !r.ok && "quiet" in r) return progress(undefined, true), fail("busy", t("backup.busy"));
        if (!r) return progress(undefined, true), fail("failed", whyWords("failed", on.place.name, t));
        if (!r.ok && "why" in r && r.why === "clock_here") return progress(undefined, true), fail("clock_here", whyWords("clock_here", on.place.name, t));
      }
      progress(undefined, true);
      const s = readStatus(dataDir);
      if (s.trouble) return fail(s.trouble.why, whyWords(s.trouble.why, on.place.name, t));
      const now = standing(dataDir, s, readConfig(dataDir), Date.now());
      // `at` is the one just made; `last` the last one that has left this computer, which it may not have yet.
      print(c.json ? JSON.stringify({ ok: true, at: s.last!.at, sent: s.last!.sent, ...(now.up ? { up: now.up, ...(now.last ? { last: now.last } : {}) } : {}), ...(now.trouble ? { trouble: now.trouble } : {}) }) : [t("backup.last", { time: local(s.last!.at), sent: human(s.last!.sent) }), ...upOf(now, on.place.name, t)].join("\n"));
      return 0;
    }
    case "again": {
      const on = readConfig(dataDir)?.on;
      if (!on) return off();
      if (running) {
        const was = leftView(dataDir).ready;
        let v = await door({ do: "again" });
        if (!v) return silent();
        while (v?.again?.at === "asking") await Bun.sleep(300), (v = await door());
        if (v?.broke) return fail(v.broke.why, whyWords(v.broke.why, on.place.name, t));
        const found = v?.again?.at === "asked" ? v.again : (leftView(dataDir).ready ?? was); // it starts over already
        if (!found || !(found.files || found.entries)) return print(c.json ? JSON.stringify({ ok: true, files: 0, entries: 0 }) : t("backup.again.none", { place: on.place.name })), 0;
        print(c.json ? JSON.stringify({ ok: true, files: found.files, entries: found.entries }) : t("backup.again.found", { files: String(found.files), entries: String(found.entries) }));
        return 0;
      }
      if (!leftView(dataDir).ready) {
        const r = await startJob(dataDir, { do: "again" }, (s) => progress(s)).end;
        progress(undefined, true);
        if (!r?.ok) return fail(r?.why ?? "failed", r?.why === "no_space" ? t("backup.why.no_space") : whyWords(r?.why ?? "failed", on.place.name, t));
        if (!r.files && !r.entries) return print(c.json ? JSON.stringify(r) : t("backup.again.none", { place: on.place.name })), 0;
      }
      const { files, entries } = leftView(dataDir).ready!;
      settleAgain(dataDir);
      if (leftView(dataDir).stuck) return fail("failed", t("backup.left.stuck", { place: on.place.name }));
      print(c.json ? JSON.stringify({ ok: true, files, entries }) : t("backup.again.done", { files: String(files), entries: String(entries) }));
      return 0;
    }
    case "forget": {
      const here = readStatus(dataDir).flaws?.here;
      if (!here) return print(c.json ? JSON.stringify({ ok: true, forgotten: 0 }) : t("backup.forget.none")), 0;
      if (running) {
        if (!(await door({ do: "forget" }))) return silent();
      } else {
        const log = openLog({ path: join(dataDir, "ducter.db"), persona: "" });
        try {
          forgetHere(dataDir, (again) => log.forget!({ again }));
        } finally {
          log.close();
        }
      }
      print(c.json ? JSON.stringify({ ok: true, forgotten: here.at.length }) : t("backup.forget.done"));
      return 0;
    }
    case "stop": {
      const on = readConfig(dataDir)?.on;
      if (!on && isShut(dataDir)) return off();
      if (!on) return print(c.json ? JSON.stringify({ ok: true }) : t("backup.off")), 0;
      if (running) {
        if (!(await door({ do: "stop" }))) return silent();
      } else stopBackups(dataDir);
      print(c.json ? JSON.stringify({ ok: true }) : t("backup.stopped", { place: on.place.name }));
      return 0;
    }
    default:
      return usage();
  }
}

/** 2026-12-28 03:12, on this computer's clock. */
export function local(iso: string): string {
  const d = new Date(iso);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}
const nameIn = (path: string, t: T) => (path === "ducter.db" ? t("backup.small") : path.startsWith("saved/") ? t("backup.saved") : path);
/** Its path as well: whoever looks here may go and find it. */
const metIn = (x: string, s: Some, t: T) => ((k) => (k?.name && k.kind !== "about" ? `${k.name} (${x})` : k?.at ? `${t(`backup.met.${k.kind}`)} ${local(k.at)} (${x})` : nameIn(x, t)))(s.known?.[x]);
const namesOf = (s: Some, t: T) => `${[...new Set(s.some.map((x) => metIn(x, s, t)))].join(", ")}${s.n > s.some.length ? ", …" : ""}`;
const nameOf = (pick: PlacePick, words: string[]) => ("bucket" in pick ? pick.bucket.bucket : words.join(" "));

/** The words after `to` or `restore`: an address and a bucket, a folder, or a place by its name. */
async function findPick(words: string[], c: BackupCtx, line: (prompt: string, hidden: boolean) => Promise<string>): Promise<PlacePick | undefined> {
  const said = words.join(" ");
  const bucket = /^https?:\/\//i.test(words[0]!) || ((words.length === 2 || words.length === 3) && !existsSync(said) && /^[a-z0-9.-]+\.[a-z]{2,}(:\d+)?(\/\S*)?$/i.test(words[0]!));
  if (bucket) {
    const id = await line(c.t("backup.key.id"), false);
    const secret = await line(c.t("backup.key.secret"), true);
    return id && secret ? pickOf({ bucket: { address: words[0], bucket: words[1] ?? "", id, secret, ...(words[2] ? { region: words[2] } : {}) } }) : undefined;
  }
  const same = (o: PlaceOffer, by: string) => by.toLowerCase() === said.toLowerCase();
  const offers = await offersOf(c.dataDir, c.places).offers();
  const named = offers.filter((o) => same(o, o.name) || same(o, `${o.name} ${o.account ?? ""}`.trim()));
  if (named.length === 1) return { offer: named[0]!.id };
  if (named.length > 1) return undefined; // two accounts: which one has to be said
  return said.includes("/") || said.includes("\\") || said.startsWith(".") || existsSync(said) ? { folder: resolve(said.replace(/^~(?=\/|$)/, process.env.HOME ?? "~")) } : undefined;
}
