// What Ducter is asked when the person says something about work with a list (design/work-engine.md §5a): it
// answers from the record and from nothing else. One question, one answer, no tools: what it read is all that it
// was given, so nothing it says rests on a summary of a summary.
import { type AgreedLine, type TaskListView } from "@ducter/protocol";
import { verdictJson } from "./judge.ts";

export interface FrontFacts {
  title: string;
  now: string;
  /** The person's time zone: every time it reads and says is theirs. */
  zone?: string;
  /** The page, in its order: named by place, from 1. */
  page: Pick<AgreedLine, "text" | "at" | "both" | "about">[];
  /** What it suggested and nobody answered. */
  asks: string[];
  /** Words of theirs that aren't on the page yet, newest last. */
  unread: string[];
  list: Pick<TaskListView, "done" | "left" | "rest" | "items" | "added">;
  /** AIs at work on it now, and how many of them have read the page as it stands. */
  readers?: { at: number; read: number };
  reports: { at: string; by: string; text: string }[];
  /** The talk before this, oldest first. */
  talk: { who: "person" | "ducter" | "maker"; at: string; text: string }[];
  /** What the person just said. */
  said: { at: string; text: string }[];
  /** Whether somebody is at work on it this moment, who gets these words too. */
  working: boolean;
}
export interface FrontAnswer {
  answer: string;
  /** Their words ask for something to be done, and nobody is at work. */
  work?: boolean;
  /** What only the one who makes it can say. */
  ask?: string;
  /** Lines for the page that the person didn't say themself. `over`: places on the page it would take the place of. */
  suggest?: { text: string; over: number[] }[];
}
export type FrontAsk = (f: FrontFacts) => Promise<FrontAnswer>;

export const FRONT_SYSTEM = "You are Ducter, the person's partner for a big piece of work. Others build it; you speak for the whole, from the record you are given. You answer with one JSON object and nothing else. You never use tools.";

const data = (t: string) => t.replace(/[<>]/g, (c) => (c === "<" ? "‹" : "›"));
const flat = (t: string) => data(t).replace(/\s+/g, " ").trim();

export function frontPrompt(f: FrontFacts): string {
  const when = (iso: string) => new Date(iso).toLocaleString("sv-SE", { timeZone: f.zone ?? "UTC", dateStyle: "short", timeStyle: "short" });
  const item = (x: TaskListView["items"][number]) =>
    `- ${flat(x.name)}${x.done && x.at !== "done" ? ` (done when: ${flat(x.done)})` : ""}${x.at === "done" ? `: done, ${x.proof?.kind === "person" ? "the person said it is good" : x.proof?.kind === "merged" ? "its pull request went in" : `checked${x.proof?.who ? ` by ${x.proof.who}` : " by another"}`}${x.changed ? ", but changed since" : ""}` : `: ${x.checking ? "being checked" : x.changed ? "it was checked, then its maker changed it; nobody has looked at it since" : x.state === "made" ? "its maker says it is finished; nobody has checked it" : x.state === "failed" ? "tried, does not work yet" : x.at === "next" ? "not begun" : "begun"}`}${x.after?.length ? `; after ${x.after.map(flat).join(", ")}` : ""}${x.note ? `; ${flat(x.note)}` : ""}`;
  const part = (at: string, name: string) => ((xs) => (xs.length ? [`${name}:`, ...xs.map(item)] : []))(f.list.items.filter((x) => x.at === at));
  return [
    `The work: ${flat(f.title)}. Now: ${when(f.now)}.`,
    "<agreed> What the person said or said yes to, word for word. It counts for every part of the work, and over everything below; where two lines can't both hold, the one said later does.",
    ...(f.page.length ? f.page.map((l, i) => `${i + 1}. ${l.about ? `(${data(l.about)}) ` : ""}${data(l.text)}${l.both ? " (changed on two devices at once: both stand until the person keeps one)" : ""} [${when(l.at)}]`) : ["(nothing yet)"]),
    "</agreed>",
    ...(f.unread.length ? ["<not_on_the_page_yet> Also their words; what holds of them is still being read.", ...f.unread.map((t) => `- ${data(t)}`), "</not_on_the_page_yet>"] : []),
    ...(f.asks.length ? ["<suggested> You suggested these for the page and the person hasn't answered: they do not count.", ...f.asks.map((t) => `- ${data(t)}`), "</suggested>"] : []),
    `<list> ${f.list.done} done, ${f.list.left} left. As a whole: ${f.list.rest}.${f.readers ? ` ${f.readers.at} at work now, ${f.readers.read} of them have read the page as it stands.` : ""}`,
    ...part("now", "Worked on now"), ...part("begun", "Begun"), ...part("next", "Not begun"), ...part("done", "Done, newest first"),
    "</list>",
    ...(f.reports.length ? ["<reports> What those at work last said. A report is its writer's word, not proof.", ...f.reports.map((r) => `- [${when(r.at)}] ${flat(r.by)}: ${flat(r.text)}`), "</reports>"] : []),
    ...(f.talk.length ? ["<talk> Before this.", ...f.talk.map((t) => `${t.who === "person" ? "Person" : t.who === "ducter" ? "You" : "The one building it"} [${when(t.at)}]: ${data(t.text)}`), "</talk>"] : []),
    "<said_now>",
    ...f.said.map((s) => data(s.text)),
    "</said_now>",
    `The person's words in <said_now> are already on the record, whole, and ${f.working ? "those at work have them too" : "nobody is at work, so nobody has begun on them"}. Answer the person.`,
    "Return {\"answer\": \"...\", \"work\": true|false, \"ask\": \"...\", \"suggest\": [{\"text\": \"...\", \"over\": [1]}]}.",
    "answer: in the language their words are written in (a word about a language changes the work, not your answer), the answer first, in one to four short plain sentences, warm and direct. Only what stands above, with who checked it or who says so when that matters, and the day, not the clock time. Give what they decided in their own words. Never call a thing done that only its maker calls finished. What they ask for now isn't there until somebody has made it: say what will hold, never that it is so already. What the record doesn't say, say that it doesn't; never guess, least of all about the code. When what they now say goes against a line of <agreed>, the new words hold: say what they replace. Never say that something will be done by a time, or that you did what you didn't.",
    `work: ${f.working ? "false" : "true only when their words ask for something to be made, changed, checked or gone on with now. A question, a remark, a decision for later, or a wish to stop or wait: false"}.`,
    "ask: when only the one building it can know (a detail of the code, why it did something), the question for them in one sentence, and say in answer that you have asked. Otherwise leave it out.",
    "suggest: nearly always leave it out. What the person says themself comes to the page by itself, never suggest that. Only for what the whole work clearly needs settled and they haven't said, or two lines of <agreed> that could be one (over: their numbers): one line, in their language, as they could have said it.",
  ].join("\n");
}

export function parseFront(text: string): FrontAnswer {
  const j = verdictJson(text) as Record<string, unknown>;
  const answer = typeof j.answer === "string" ? j.answer.trim() : "";
  if (!answer) throw new Error("no answer in it");
  const ask = typeof j.ask === "string" ? j.ask.trim().slice(0, 600) : "";
  const suggest = (Array.isArray(j.suggest) ? j.suggest : []).flatMap((s: { text?: unknown; over?: unknown }) => (typeof s?.text === "string" && s.text.trim() ? [{ text: s.text.trim(), over: (Array.isArray(s.over) ? s.over : []).filter((n): n is number => Number.isInteger(n)) }] : [])).slice(0, 2);
  return { answer: answer.slice(0, 4_000), ...(j.work === true ? { work: true } : {}), ...(ask ? { ask } : {}), ...(suggest.length ? { suggest } : {}) };
}

/** Asks it once, and once more when the answer can't be read. */
export const frontAsk = (ask: (prompt: string) => Promise<string>): FrontAsk => async (f) => {
  const p = frontPrompt(f);
  try {
    return parseFront(await ask(p));
  } catch {
    return parseFront(await ask(p));
  }
};
