// D1226: what lists call a task. Its title is one whole line that says the work, shown where there is
// room. Its name is the thing first and nothing every other row also says, short enough for the narrowest row
// to hold it whole (measured: the sidebar at 1000 has 124 beside its time: 20 letters, or 9 Han characters).
// A model writes it (task_open, task_retitle, or one cheap call for the doors with no partner in them);
// code only guards it here. A task that reviews or tests another's work has that work's name and its role.
import { fill, words } from "./lang.ts";
import { nameWidth } from "./names.ts";

/** The most columns a name takes (a Han character counts two): what the narrowest row holds. */
export const TASK_NAME_MAX = 20;
/** What a writer is asked for, a little under it. */
export const TASK_NAME_ASK = "at most 8 Han characters or 18 letters";
/** What the partner is asked for: one wording, in task_open and task_retitle (its test: core/eval/names). */
export const TASK_NAME_FIELD = `The name its row shows in a narrow list, ${TASK_NAME_ASK}; longer is cut off. "Fix Acme app crashing when a photo is rotated" is "Photo rotation", "给 Acme 官网加深色模式" is "官网深色模式": the thing alone, without the name of the product or project and without what is done to it. Two about one thing: the part that differs. A PR or issue number only when nothing else tells it apart, never first.`;

/** What a task does to another task's work, as whoever opened it recorded it: never read from its words. */
export const CHECK_KINDS = ["review", "test"] as const;
export type CheckKind = (typeof CHECK_KINDS)[number];
export interface TaskChecks {
  /** The task whose work it is. */
  task: string;
  as: CheckKind;
}

/** Said after a name, small and never cut. */
export interface TaskRole {
  /** round: one round of an Auto, which the name is then. */
  as: CheckKind | "round";
  /** The task whose work it reviews or tests (its row stands above); none: nobody said which. */
  of?: string;
  /** A cheap reading of the titles said so, not whoever opened it: only for how lists draw it. Nothing that
   *  decides (who reviewed what, who may merge or approve) may read a role, and this one least of all. */
  read?: true;
  /** The second review of the same work says 2, the third 3; the first says nothing. */
  n?: number;
  /** A round: when it began. */
  at?: string;
}

const ROLE_WORDS = { zh: { review: "复审", test: "实测", with: "{name}（{word}）" }, en: { review: "Review", test: "Test", with: "{name} ({word})" } };
/** Name and role as one string, where no second element can stand beside the name (a mention, a chat app). */
export function nameSaid(c: { title: string; name?: string; role?: TaskRole }, lang: string): string {
  if (c.role?.as === "round") return c.title; // an Auto's round says its day itself
  const name = c.name || c.title;
  if (!c.role) return name;
  const w = words(ROLE_WORDS, lang);
  return fill(w.with, { name, word: c.role.n ? `${w[c.role.as]} ${c.role.n}` : w[c.role.as] });
}

const END = /[\s。.，,；;：:]+$/;
const PAIRS = ['""', "''", "“”", "‘’", "「」", "『』"];
/** Without the one pair of quotes around the whole; quotes around a part of it (「继续」按钮) are its own. */
function unquoted(s: string): string {
  const p = PAIRS.find((q) => s.length > 2 && s.startsWith(q[0]!) && s.endsWith(q[1]!));
  const inner = p && s.slice(1, -1).trim();
  return inner && !inner.includes(p[0]!) && !inner.includes(p[1]!) ? inner : s;
}

const HAN = /\p{Script=Han}/u;

const REPO = /[\w.-]+\/[\w.-]+/g;
const NUMBER = /(?:\b(?:PRs?|issues?)\s*)?#\s?\d+(?:\s*[–-]\s*#?\d+)?|\b(?:PRs?|issues?)\s*\d+|^\d+$/gi;
/** The name tells nobody what the thing is: a number, or a repository or project, with at most a verb beside it. */
export function saysNothing(name: string, project = ""): boolean {
  const bare = name.replace(REPO, " ").replace(NUMBER, " ");
  const short = project.split("/").at(-1) ?? "";
  const rest = (short ? bare.replace(new RegExp(short.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), " ") : bare).replace(/[^\p{L}\p{N}]+/gu, "");
  if (!rest) return true;
  // "接手 #12", "Mem #12": what is left beside the number is a verb or a product, never the thing.
  return new RegExp(NUMBER.source, "i").test(name) && nameWidth(rest) <= 7;
}

/**
 * A name as kept, or undefined when it can't be one: empty, cut, too wide for a row, in Han characters
 * for a person whose own title has none, or a bare number or repository (D1259), which tells nobody what the thing is:
 * lists say the title until a better one comes. Meaning is the writer's; nothing else here reads it.
 */
export function cleanName(raw: unknown, title: string): string | undefined {
  if (typeof raw !== "string") return undefined;
  const s = unquoted(raw.replace(/\s+/g, " ").trim().replace(END, "")).replace(END, "");
  if (!s || /…|\.\.\./.test(s) || nameWidth(s) > TASK_NAME_MAX) return undefined;
  if (HAN.test(s) && title && !HAN.test(title)) return undefined;
  return saysNothing(s) ? undefined : s;
}

/** The same name to a person's eye. */
export const sameName = (a: string, b: string) => a.replace(/\s+/g, "").toLowerCase() === b.replace(/\s+/g, "").toLowerCase();

/** `name`, with the first number that makes it no other's (「登录页」, 「登录页 2」), still no wider than a row. */
export function ownName(name: string, others: readonly string[]): string {
  const taken = (s: string) => others.some((o) => sameName(o, s));
  if (!taken(name)) return name;
  for (let n = 2; ; n++) {
    let base = name;
    while (nameWidth(`${base} ${n}`) > TASK_NAME_MAX) base = [...base].slice(0, -1).join("").trimEnd();
    if (!taken(`${base} ${n}`)) return `${base} ${n}`;
  }
}
