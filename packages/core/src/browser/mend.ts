// A computer whose browser can't start (D1230), on the home's side, for the home and every worker alike:
// a task that met it is held, not failed and not left to retry on a timer. What it waits for is its own launch
// (that computer's Chrome, that profile, with that computer's flags and Exit): that is what is tried again, and
// the task goes on once it has really started, never because something else did. The person hears of it once, where
// their waiting task lives, with the line to run; with no task waiting, the computer's card is enough.
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { AbilityReason, Bodies, DeviceView, TaskCard } from "@ducter/protocol";
import { againAfter, STOOD_MS } from "./can-start.ts";
import { splitProfile } from "./remote.ts";
import { cantStart, LINES, saidOn, START_REFUSED, troubleOf, type BrowserTrouble, type TroubleWhy } from "./trouble.ts";

export const BROWSER_HOLD = "browser:mend:";
/** Mended and broken the same way again within this long, it isn't said a second time. */
const AGAIN_MS = 24 * 3600_000;

type Seen = Pick<DeviceView, "id" | "name" | "home" | "state" | "abilities">;
/** By computer and cause: the partners whose conversation has it ("": the first's), and since when it is over. */
type Told = Record<string, Record<string, { to: string[]; over?: number }>>;
/** One browser of Ducter's: a profile on a computer. */
interface Launch {
  profile: string;
  device: string;
  /** Why it last didn't start. */
  trouble?: BrowserTrouble;
  /** Starts that failed in a row, when it is tried next, when it was good again. */
  tries: number;
  next: number;
  goodAt: number;
  /** How often it has started. */
  worked: number;
  trying?: true;
}

export interface BrowserMendOptions {
  tasks: { get(id: string): TaskCard | undefined; list(): TaskCard[]; setState(id: string, attention: TaskCard["attention"], residency: TaskCard["residency"], reason?: string): void };
  devices: () => Promise<Seen[]>;
  /** One computer, one key, however a place names it. */
  deviceKey: (device: string) => string;
  open: (taskId: string) => Pick<Bodies["task_open"], "bound"> | undefined;
  /** Whose conversation a task lives in (absent: the first partner's). */
  ownerOf?: (taskId: string) => string | undefined;
  /** Said in that partner's conversation. */
  say: (text: string, owner?: string) => void;
  tell: (taskId: string, text: string) => Promise<unknown>;
  /** The person's Stop stands on it (D1229): its browser being back wakes nothing there. Looked at again when they go on. */
  stopped: (taskId: string) => boolean;
  /** Words wait to reach it already (the person has it in their terminal): none are put behind them. */
  queued?: (taskId: string) => boolean;
  /** Starts that profile's browser, for real; the host says how it went (`started`). */
  start: (profile: string) => Promise<unknown>;
  /** The profile a task's place names, for one that isn't attached (after a restart, a start refused). */
  profileOf: (card: TaskCard) => string;
  /** What `onCard` says may have changed. */
  changed?: () => void;
  /** Start again a task whose start met it. */
  reopen: (taskId: string) => Promise<unknown>;
  lang: () => string | undefined;
  /** Keeps what was said, so a restart says nothing twice. */
  path: string;
  /** This computer itself: a folder copied to another one has said nothing there. */
  me: string;
  now?: () => number;
}

const WHY: Record<TroubleWhy, string> = {
  sandbox: "the system there doesn't let it start its sandbox",
  libraries: "system libraries it needs are missing there",
  image: "the container's image there lacks a library it needs",
  disk: "the disk there is full",
  memory: "the system there stopped it for lack of memory",
  profile: "another program has its profile open",
  unknown: "it ends by itself as it starts",
};

/** What the person reads, once: what is wrong, the one line, and that nothing else is needed of them. */
export function browserWords(lang: string | undefined, d: { name: string; reason: string; detail?: string; line?: string; tap?: boolean; waiting?: string; more?: number; other?: string }): string {
  const zh = /^zh/i.test(lang ?? "");
  const line = LINES.has(d.reason);
  const said = line || !d.detail ? "" : d.detail;
  if (zh) {
    const why =
      { browser_sandbox: "那边的系统不让它开安全沙盒", browser_deps: "那边缺几个它要用的系统库", browser_image: "那个容器的镜像旧了，缺它要用的系统库", browser_disk: "那边的硬盘满了", browser_memory: "那边内存不够，它一打开就被系统关掉了" }[d.reason] ??
      `它一打开就自己退了${said ? `，留下的话是「${said}」` : ""}`;
    const todo = line ? `${d.reason === "browser_image" ? "在那台电脑上放 compose.yaml 的文件夹里" : "在那台电脑的终端里"}运行一次这行${d.tap ? "，再到「你的设备」里它的卡片上点「再试一次」" : "就好，不用重启，也不用回来告诉我"}：\n\n\`\`\`sh\n${d.detail}\n\`\`\`` : d.reason === "browser_disk" || d.reason === "browser_memory" ? "腾出一些来，它自己就会好。" : "我会隔一阵再试一次。想现在就试，到「你的设备」里那台电脑的卡片上点「再试一次」。" + (d.line ? `如果确定没有别的程序在用它，在那台电脑上运行这行就能打开：\n\n\`\`\`sh\n${d.line}\n\`\`\`` : "");
    const waits = d.waiting ? `「${d.waiting}」${d.more ? `和另外 ${d.more} 件事` : ""}在等它，好了会自己接着做。` : "";
    return [`${d.name} 上的浏览器打不开：${why}。${waits}${todo}`, d.other ? `${d.other} 也能上网，想换到那边做就说一声。` : ""].filter(Boolean).join("\n\n");
  }
  const why =
    { browser_sandbox: "the system there doesn't let it start its security sandbox", browser_deps: "a few system libraries it needs are missing there", browser_image: "that container's image is too old and lacks libraries it needs", browser_disk: "the disk there is full", browser_memory: "there isn't enough memory, and the system closes it as it starts" }[d.reason] ??
    `it closes by itself as it starts${said ? `, and all it said was "${said}"` : ""}`;
  const todo = line ? `Run this line once ${d.reason === "browser_image" ? "in the folder with compose.yaml on that computer" : "in a terminal on that computer"}${d.tap ? ", then tap Try again on its card in Your devices" : ". No restart, and no need to come back and tell me"}:\n\n\`\`\`sh\n${d.detail}\n\`\`\`` : d.reason === "browser_disk" || d.reason === "browser_memory" ? "Free some up and it comes back by itself." : "I'll try it again now and then. To try it now, tap Try again on that computer's card in Your devices." + (d.line ? ` If you're sure no other program is using it, this line on that computer lets it open:\n\n\`\`\`sh\n${d.line}\n\`\`\`` : "");
  const waits = d.waiting ? `"${d.waiting}"${d.more ? ` and ${d.more} more` : ""} ${d.more ? "are" : "is"} waiting for it and will carry on once it's back. ` : "";
  return [`The browser on ${d.name} can't start: ${why}. ${waits}${todo}`, d.other ? `${d.other} can browse too: say so if you'd rather have it done there.` : ""].filter(Boolean).join("\n\n");
}

const RESTS = new Set(["blocked", "working", "queued"]);

export function createBrowserMend(o: BrowserMendOptions) {
  const now = o.now ?? Date.now;
  const key = (d: string) => o.deviceKey(d || "local");
  const launches = new Map<string, Launch>();
  const launchOf = (profile: string): Launch => {
    let l = launches.get(profile);
    if (!l) launches.set(profile, (l = { profile, device: key(splitProfile(profile)?.device ?? "local"), tries: 0, next: Number.NEGATIVE_INFINITY, goodAt: Number.NEGATIVE_INFINITY, worked: 0 }));
    return l;
  };
  /** Which launch a task waits for, and how often that had worked when it began to, or was last woken: one more wakes it. */
  const held = new Map<string, { launch: Launch; worked: number; woken?: true }>();
  const names = new Map<string, string>();
  const broken = new Set<string>();
  let told: Told = {};
  try {
    const j = JSON.parse(readFileSync(o.path, "utf8"));
    if (j?.me === o.me && j.by && typeof j.by === "object") told = j.by;
  } catch {}
  const keep = () => {
    try {
      mkdirSync(dirname(o.path), { recursive: true, mode: 0o700 });
      const part = `${o.path}.${randomBytes(3).toString("hex")}`;
      writeFileSync(part, JSON.stringify({ me: o.me, by: told }), { mode: 0o600 });
      renameSync(part, o.path);
    } catch {}
  };
  const ownerOf = (c: TaskCard) => o.ownerOf?.(c.taskId) ?? "";
  const reason = (device: string) => `${BROWSER_HOLD}${names.get(device) ?? device}`;
  const onHold = (c: TaskCard | undefined) => c?.attention === "blocked" && !!c.reason?.startsWith(BROWSER_HOLD);
  const refused = (c: TaskCard) => c.attention === "failed" && !!c.cant && START_REFUSED.test(`${c.cant.detail ?? ""} ${c.reason ?? ""}`);
  /** Every task that waits for a launch: held (after a restart by what its card says), or its start was refused. */
  const waiting = () =>
    o.tasks.list().flatMap((card) => {
      if (!onHold(card) && !refused(card)) return [];
      let w = held.get(card.taskId);
      if (!w) {
        const launch = launchOf(o.profileOf(card));
        held.set(card.taskId, (w = { launch, worked: launch.worked }));
      }
      return o.stopped(card.taskId) ? [] : [{ card, w }]; // what it waits for is kept for when they go on
    });

  const good = (l: Launch) => {
    l.worked++;
    delete l.trouble;
    l.next = now() + againAfter(l.tries);
    if (l.goodAt === Number.POSITIVE_INFINITY) l.goodAt = now();
  };
  const attempt = (l: Launch) => {
    if (l.trying) return;
    l.trying = true;
    const was = l.worked;
    void Promise.resolve()
      .then(() => o.start(l.profile))
      .then(
        () => {
          if (l.worked !== was) return;
          // It was running already: news only when its start wasn't seen (before a restart, or after the trouble).
          if (l.trouble || !l.worked) good(l);
          else l.next = now() + againAfter(l.tries);
        },
        (e) => {
          if (l.next <= now()) l.next = now() + againAfter(++l.tries); // it never got as far as a start
          console.warn(`[browser] still can't start on ${names.get(l.device) ?? l.device}:`, (e as Error).message);
        },
      )
      .finally(() => {
        l.trying = undefined;
        void look();
      });
  };

  let reading: Promise<void> | undefined;
  let again = false;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failed = 0;
  const lookIn = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => void look(), Math.max(1_000, ms));
    (timer as { unref?: () => void }).unref?.();
  };
  /** A reading that said nothing: again a second later, then twice as long each time, a minute at most. */
  const lookLater = () => lookIn(Math.min(1_000 * 2 ** Math.min(failed++, 6), 60_000));
  const read = async () => {
    const all = await o.devices();
    if (stopped) return;
    if (!all.some((d) => d.home)) return lookLater();
    const byKey = new Map(all.map((d) => [key(d.home ? "local" : d.id), d]));
    for (const [id, d] of byKey) names.set(id, d.name);
    for (const { card, w } of waiting()) {
      if (!onHold(card)) continue;
      const id = w.launch.device;
      // Its computer was removed: no browser there comes back, and the card says what is true instead.
      if (!byKey.has(id)) {
        o.tasks.setState(card.taskId, "blocked", card.residency, `device:unreachable:${card.reason!.slice(BROWSER_HOLD.length)}`);
        held.delete(card.taskId);
      } else if (card.reason !== reason(id)) o.tasks.setState(card.taskId, "blocked", card.residency, reason(id)); // held before its name was read
    }
    let next = Number.POSITIVE_INFINITY;
    let kept = false;
    for (const [id, d] of byKey) {
      const web = d.abilities.find((a) => a.id === "web");
      if (d.state !== "awake" || !web || web.setup === "installing") continue;
      const waits = waiting().filter(({ w }) => w.launch.device === id);
      // Through the person's own Chrome, 上网 is on while Ducter's own browser may still not start.
      const whole = web.own && !web.own.only ? web.own : cantStart(web.reason) ? { reason: web.reason!, detail: web.detail ?? "" } : undefined;
      if (whole) broken.add(id);
      else if (broken.delete(id)) for (const { w } of waits) w.launch.next = Number.NEGATIVE_INFINITY; // back: theirs is tried now
      // Said where the work that waits lives, once for each cause in each conversation.
      const causes = new Map<string, { said: { detail: string; line?: string }; cards: TaskCard[] }>();
      for (const { card, w } of waits) {
        const s = whole ?? (w.launch.trouble && saidOn(w.launch.trouble));
        if (!s) continue;
        const c = causes.get(s.reason) ?? { said: s, cards: [] };
        c.cards.push(card);
        causes.set(s.reason, c);
      }
      for (const [cause, t] of Object.entries(told[id] ?? {})) {
        if (causes.has(cause) || whole?.reason === cause) {
          if (t.over !== undefined) delete t.over, (kept = true);
        } else if (t.over === undefined) (t.over = now()), (kept = true);
        else if (now() - t.over > AGAIN_MS) delete told[id]![cause], (kept = true);
      }
      for (const [cause, { said, cards }] of causes) {
        const t = ((told[id] ??= {})[cause] ??= { to: [] });
        const groups = new Map<string, TaskCard[]>();
        for (const c of cards) groups.set(ownerOf(c), [...(groups.get(ownerOf(c)) ?? []), c]);
        for (const [owner, mine] of groups) {
          if (t.to.includes(owner)) continue;
          t.to.push(owner);
          kept = true;
          // Another computer is only named where the person tied the work to none.
          const free = mine.every((c) => ((b) => !b?.only && !b?.named)(o.open(c.taskId)?.bound));
          const not = new Set(mine.flatMap((c) => o.open(c.taskId)?.bound?.not ?? []).map(key));
          const other = free ? [...byKey].find(([k, x]) => x.state === "awake" && k !== id && !not.has(k) && x.abilities.some((a) => a.id === "web" && a.state === "on" && !a.setup && !a.own))?.[1] : undefined;
          o.say(browserWords(o.lang(), { name: d.name, reason: cause, ...(said.detail ? { detail: said.detail } : {}), ...(said.line ? { line: said.line } : {}), ...(web.tap ? { tap: true } : {}), waiting: mine[0]!.title, ...(mine.length > 1 ? { more: mine.length - 1 } : {}), ...(other ? { other: other.name } : {}) }), owner || undefined);
        }
      }
      for (const { card: { taskId }, w } of waits) {
        const card = o.tasks.get(taskId);
        if (!card || (!onHold(card) && !refused(card)) || o.stopped(taskId)) continue; // dropped, stopped, or taken up, while the others were told
        const l = w.launch;
        if (onHold(card)) {
          if (w.woken) continue; // told, and those words are on their way: whatever starts meanwhile, no second copy
          if (o.queued?.(taskId)) {
            next = Math.min(next, now() + againAfter(1));
            continue;
          }
        }
        if (l.worked > w.worked) {
          const was = w.worked;
          w.woken = true;
          w.worked = l.worked; // once for each time it came back, whatever becomes of its card
          await (onHold(card) ? o.tell(card.taskId, `Ducter's browser starts on ${d.name} again. Go on from where you stopped.`) : o.reopen(card.taskId)).catch((e) => {
            w.worked = was;
            delete w.woken;
            l.next = now() + againAfter(1);
            console.warn(`[browser] couldn't tell ${card.taskId} it is back:`, (e as Error).message);
          });
          if (stopped) return;
        } else if (web.state !== "off" && web.reason !== "env_off" && l.next <= now()) attempt(l);
        if (!l.trying) next = Math.min(next, l.next);
      }
    }
    if (kept) keep();
    failed = 0;
    clearTimeout(timer);
    if (next !== Number.POSITIVE_INFINITY) lookIn(next - now());
  };
  /** One reading at a time; one asked for meanwhile runs after it. */
  const look = (): Promise<void> => {
    if (stopped) return Promise.resolve();
    if (reading) return (again = true), reading;
    reading = read()
      .catch((e) => {
        if (stopped) return;
        lookLater();
        console.warn("[browser] couldn't read which computers can browse:", (e as Error).message);
      })
      .finally(() => {
        reading = undefined;
        if (again) (again = false), void look();
      });
    return reading;
  };

  return {
    look,
    /** The home stops: a reading under way changes nothing after its Log closed. */
    stop: () => {
      stopped = true;
      clearTimeout(timer);
    },
    /** A real start of a profile's browser, whoever needed it (host.ts): the one thing that wakes what waits for it. */
    started(profile: string, error?: unknown) {
      const l = error === undefined ? launches.get(profile) : launchOf(profile);
      if (!l) return;
      if (error === undefined) good(l);
      else {
        if (now() - l.goodAt > STOOD_MS) l.tries = 0;
        l.goodAt = Number.POSITIVE_INFINITY; // counted from its next good start
        l.next = now() + againAfter(++l.tries);
        l.trouble = troubleOf(error) ?? l.trouble;
      }
      o.changed?.();
      void look();
    },
    /** The person tapped Try again on that computer's card. */
    retry(device: string) {
      for (const l of launches.values()) if (l.device === key(device)) l.next = Number.NEGATIVE_INFINITY;
      void look();
    },
    /** What that computer's card says when a bare Chrome starts there and the one a waiting task needs doesn't. */
    onCard(device: string): { reason: AbilityReason; detail: string; line?: string; only: true } | undefined {
      const mine = [...launches.values()].filter((l) => l.trouble && l.device === key(device));
      if (!mine.length) return undefined;
      const l = waiting().find(({ w }) => mine.includes(w.launch))?.w.launch;
      return l?.trouble && { ...saidOn(l.trouble), only: true };
    },
    /** A task met it: held there, and this is what it hears. The line to run is the person's, never the task's. */
    hold(taskId: string, profile: string, trouble: BrowserTrouble): string {
      const l = launchOf(profile);
      l.trouble ??= trouble;
      held.set(taskId, { launch: l, worked: l.worked });
      const c = o.tasks.get(taskId);
      if (c) o.tasks.setState(taskId, "blocked", c.residency, reason(l.device));
      void look();
      return `Ducter's browser can't start on ${names.get(l.device) ?? "this computer"}: ${WHY[trouble.why]}. Trying again won't help until that is mended, and only the person can mend it: Ducter tells them how, so don't ask them, and never start a browser another way or change the system for it. Ducter holds this task and tells you when the browser is back: set no timer. Finish what needs no browser, if anything, then end your turn.`;
    },
    /** What a held task's card says when its turn ends (runner.ts); undefined: it isn't held, or it is done without. */
    held(taskId: string): string | undefined {
      const w = held.get(taskId);
      const c = o.tasks.get(taskId);
      // It asked something of its own: that stands, and it is told once that is answered.
      if (w && !w.woken && c?.attention === "needs_you") return undefined;
      if (!w || w.woken || !c || !RESTS.has(c.attention)) return void held.delete(taskId); // over, or told already
      setTimeout(() => void look(), 0); // back meanwhile: told as soon as its card says it waits
      return reason(w.launch.device);
    },
    /** Its card rests on this: told once its browser has started, by nobody else. */
    waits: (taskId: string) => onHold(o.tasks.get(taskId)),
    /** It waits no more: its browser answered it. A Stop lets nothing go (`stopped`): what it waits for is there when they go on. */
    release: (taskId: string) => void held.delete(taskId),
  };
}
export type BrowserMend = ReturnType<typeof createBrowserMend>;
