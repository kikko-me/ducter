// A computer whose browser can't start (D-PENDING-BROWSER), on the home's side, for the home and every worker alike:
// it reads each computer's 上网 as the devices frame has it. The person hears it once, with the line to run,
// whether a task met it or nobody had yet (a home that was already broken when it took the update). A task
// that met it is held, not failed and not left to retry on a timer, and goes on by itself once that
// computer's 上网 is on again.
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Bodies, DeviceView, TaskCard } from "@ducter/protocol";
import { cantStart, type BrowserTrouble, type TroubleWhy } from "./trouble.ts";

export const BROWSER_HOLD = "browser:mend:";
/** What a start that met it says (runner/browser.ts: the sidecar's refusal), on the failed task's card. */
const START_REFUSED = /browser tasks are unavailable: Ducter's browser can't start/;
/** Mended and broken the same way again within this long, it isn't said a second time. */
const AGAIN_MS = 24 * 3600_000;
/** The person just added 上网 and is looking at its card, which says it there. */
const LOOKING_MS = 10 * 60_000;

const BACK_MS = 2 * 60_000;

type Seen = Pick<DeviceView, "id" | "name" | "home" | "state" | "abilities">;
/** `quiet`: known, but not said in the conversation (they were looking at its card). */
type Told = Record<string, { reason: string; detail: string; at: number; quiet?: true }>;

export interface BrowserMendOptions {
  tasks: { get(id: string): TaskCard | undefined; list(): TaskCard[]; setState(id: string, attention: TaskCard["attention"], residency: TaskCard["residency"], reason?: string): void };
  devices: () => Promise<Seen[]>;
  /** One computer, one key, however a place names it. */
  deviceKey: (device: string) => string;
  open: (taskId: string) => Pick<Bodies["task_open"], "bound"> | undefined;
  say: (text: string) => void;
  tell: (taskId: string, text: string) => Promise<unknown>;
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
export function browserWords(lang: string | undefined, d: { name: string; reason: string; detail?: string; waiting?: string; more?: number; other?: string }): string {
  const zh = /^zh/i.test(lang ?? "");
  const line = d.reason === "browser_sandbox" || d.reason === "browser_deps" || d.reason === "browser_image";
  const said = line || !d.detail ? "" : d.detail;
  if (zh) {
    const why =
      { browser_sandbox: "那边的系统不让它开安全沙盒", browser_deps: "那边缺几个它要用的系统库", browser_image: "那个容器的镜像旧了，缺它要用的系统库", browser_disk: "那边的硬盘满了", browser_memory: "那边内存不够，它一打开就被系统关掉了" }[d.reason] ??
      `它一打开就自己退了${said ? `，留下的话是「${said}」` : ""}`;
    const todo = line ? `${d.reason === "browser_image" ? "在那台电脑上放 compose.yaml 的文件夹里" : "在那台电脑的终端里"}运行一次这行就好，不用重启，也不用回来告诉我：\n\n\`\`\`sh\n${d.detail}\n\`\`\`` : d.reason === "browser_disk" || d.reason === "browser_memory" ? "腾出一些来，它自己就会好。" : "我会隔一阵再试一次。它在「你的设备」里那台电脑的卡片上。";
    const waits = d.waiting ? `「${d.waiting}」${d.more ? `和另外 ${d.more} 件事` : ""}在等它，好了会自己接着做。` : "";
    return [`${d.name} 上的浏览器打不开：${why}。${waits}${todo}`, d.other ? `${d.other} 也能上网，想换到那边做就说一声。` : ""].filter(Boolean).join("\n\n");
  }
  const why =
    { browser_sandbox: "the system there doesn't let it start its security sandbox", browser_deps: "a few system libraries it needs are missing there", browser_image: "that container's image is too old and lacks libraries it needs", browser_disk: "the disk there is full", browser_memory: "there isn't enough memory, and the system closes it as it starts" }[d.reason] ??
    `it closes by itself as it starts${said ? `, and all it said was "${said}"` : ""}`;
  const todo = line ? `Run this line once ${d.reason === "browser_image" ? "in the folder with compose.yaml on that computer" : "in a terminal on that computer"}. No restart, and no need to come back and tell me:\n\n\`\`\`sh\n${d.detail}\n\`\`\`` : d.reason === "browser_disk" || d.reason === "browser_memory" ? "Free some up and it comes back by itself." : "I'll try it again now and then. It's on that computer's card in Your devices.";
  const waits = d.waiting ? `"${d.waiting}"${d.more ? ` and ${d.more} more` : ""} ${d.more ? "are" : "is"} waiting for it and will carry on once it's back. ` : "";
  return [`The browser on ${d.name} can't start: ${why}. ${waits}${todo}`, d.other ? `${d.other} can browse too: say so if you'd rather have it done there.` : ""].filter(Boolean).join("\n\n");
}

export function createBrowserMend(o: BrowserMendOptions) {
  const now = o.now ?? Date.now;
  const key = (d: string) => o.deviceKey(d || "local");
  /** Tasks held in this process, and the computer each waits for. */
  const held = new Map<string, string>();
  const names = new Map<string, string>();
  const back = new Map<string, number>();
  const installing = new Map<string, number>();
  let told: Told = {};
  try {
    const j = JSON.parse(readFileSync(o.path, "utf8"));
    if (j?.me === o.me && j.told && typeof j.told === "object") told = j.told;
  } catch {}
  const keep = () => {
    try {
      mkdirSync(dirname(o.path), { recursive: true, mode: 0o700 });
      const part = `${o.path}.${randomBytes(3).toString("hex")}`;
      writeFileSync(part, JSON.stringify({ me: o.me, told }), { mode: 0o600 });
      renameSync(part, o.path);
    } catch {}
  };
  const reason = (device: string) => `${BROWSER_HOLD}${names.get(device) ?? device}`;
  const RESTS = new Set(["blocked", "working", "queued"]);
  const OVER = new Set(["done", "done_claimed", "failed", "dropped", "superseded"]);
  /** Every task waiting on that computer's browser; after a restart, by what its card says. */
  const waiting = (device: string): TaskCard[] =>
    o.tasks.list().filter((c) => !OVER.has(c.attention) && (held.get(c.taskId) === device || (c.attention === "blocked" && !!c.reason?.startsWith(BROWSER_HOLD) && key(c.place.device ?? "") === device)));
  const refused = (device: string): TaskCard[] =>
    o.tasks.list().filter((c) => c.attention === "failed" && !!c.cant && START_REFUSED.test(`${c.cant.detail ?? ""} ${c.reason ?? ""}`) && key(c.cant.device ?? c.place.device ?? "") === device);

  let reading: Promise<void> | undefined;
  let again = false;
  let stopped = false;
  const read = async () => {
    const all = await o.devices();
    if (stopped) return;
    for (const d of all) names.set(key(d.home ? "local" : d.id), d.name);
    // Held before its computer's name was read: the card says it by name.
    for (const [taskId, id] of held) {
      const c = o.tasks.get(taskId);
      if (c?.attention === "blocked" && c.reason?.startsWith(BROWSER_HOLD) && c.reason !== reason(id)) o.tasks.setState(taskId, "blocked", c.residency, reason(id));
    }
    for (const d of all) {
      if (d.state !== "awake") continue;
      const id = key(d.home ? "local" : d.id);
      const web = d.abilities.find((a) => a.id === "web");
      if (!web) continue;
      if (web.setup === "installing") {
        installing.set(id, now());
        continue;
      }
      // Through the person's own Chrome, 上网 is on while Ducter's own browser may still not start.
      const broken = web.own ?? (cantStart(web.reason) ? { reason: web.reason!, detail: web.detail ?? "" } : undefined);
      if (web.state === "on" && !broken) {
        if (told[id] && now() - told[id].at > AGAIN_MS) delete told[id], keep();
        for (const c of waiting(id)) {
          // Its card moves once its session is back: not told twice meanwhile.
          if (now() - (back.get(c.taskId) ?? Number.NEGATIVE_INFINITY) < BACK_MS) continue;
          held.delete(c.taskId);
          back.set(c.taskId, now());
          await o.tell(c.taskId, `Ducter's browser starts on ${d.name} again. Go on from where you stopped.`).catch((e) => (back.delete(c.taskId), console.warn(`[browser] couldn't tell ${c.taskId} it is back:`, (e as Error).message)));
        }
        for (const c of refused(id)) await o.reopen(c.taskId).catch((e) => console.warn(`[browser] couldn't start ${c.taskId} again:`, (e as Error).message));
        continue;
      }
      if (!broken) continue;
      const waits = [...waiting(id), ...refused(id)];
      const was = told[id];
      if (was && was.reason === broken.reason && was.detail === broken.detail && !(was.quiet && waits.length)) continue;
      const saying = waits.length > 0 || now() - (installing.get(id) ?? Number.NEGATIVE_INFINITY) > LOOKING_MS;
      told[id] = { ...broken, at: now(), ...(saying ? {} : { quiet: true as const }) };
      keep();
      if (!saying) continue;
      // Another computer is only named where the person tied the work to none.
      const free = waits.length > 0 && waits.every((c) => ((b) => !b?.only && !b?.named)(o.open(c.taskId)?.bound));
      const not = new Set(waits.flatMap((c) => o.open(c.taskId)?.bound?.not ?? []).map(key));
      const other = free ? all.find((x) => x.state === "awake" && key(x.home ? "local" : x.id) !== id && !not.has(key(x.home ? "local" : x.id)) && x.abilities.some((a) => a.id === "web" && a.state === "on" && !a.setup)) : undefined;
      o.say(browserWords(o.lang(), { name: d.name, reason: broken.reason, ...(broken.detail ? { detail: broken.detail } : {}), ...(waits[0] ? { waiting: waits[0].title } : {}), ...(waits.length > 1 ? { more: waits.length - 1 } : {}), ...(other ? { other: other.name } : {}) }));
    }
  };
  /** One reading at a time; one asked for meanwhile runs after it. */
  const look = (): Promise<void> => {
    if (stopped) return Promise.resolve();
    if (reading) return (again = true), reading;
    reading = read()
      .catch((e) => void (stopped || console.warn("[browser] couldn't read which computers can browse:", (e as Error).message)))
      .finally(() => {
        reading = undefined;
        if (again) (again = false), void look();
      });
    return reading;
  };

  return {
    look,
    /** The home stops: a reading under way changes nothing after its Log closed. */
    stop: () => void (stopped = true),
    /** A task met it: held there, and this is what it hears. The line to run is the person's, never the task's. */
    hold(taskId: string, device: string, trouble: BrowserTrouble): string {
      const id = key(device);
      held.set(taskId, id);
      back.delete(taskId);
      const c = o.tasks.get(taskId);
      if (c) o.tasks.setState(taskId, "blocked", c.residency, reason(id));
      void look();
      return `Ducter's browser can't start on ${names.get(id) ?? "this computer"}: ${WHY[trouble.why]}. Trying again won't help until that is mended, and only the person can mend it: Ducter tells them how, so don't ask them, and never start a browser another way or change the system for it. Ducter holds this task and tells you when the browser is back: set no timer. Finish what needs no browser, if anything, then end your turn.`;
    },
    /** What a held task's card says when its turn ends (runner.ts); undefined: it isn't held, or it is done without. */
    held(taskId: string): string | undefined {
      const id = held.get(taskId);
      if (!id) return undefined;
      const c = o.tasks.get(taskId);
      if (!c || OVER.has(c.attention)) held.delete(taskId);
      return c && RESTS.has(c.attention) ? reason(id) : undefined; // it asked something of its own: that stands
    },
  };
}
export type BrowserMend = ReturnType<typeof createBrowserMend>;
