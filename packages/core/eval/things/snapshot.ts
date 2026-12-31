// D1259: the words a home would give its cards (names, waits, short questions), on a snapshot of what a client gets.
// The prompts and the guards are the home's own; only the person's own sentence to a task isn't in a snapshot.
//   import { wordsFor } from "./snapshot.ts";  await wordsFor(onHand, async (prompt) => <the model's answer>)
import type { OnHand, TaskCard } from "@ducter/protocol";
import { cleanName, sameName, TASK_NAME_MAX } from "@ducter/protocol/src/task-name.ts";
import { nameWidth } from "@ducter/protocol/src/names.ts";
import { ASK_MAX } from "@ducter/protocol/src/short.ts";
import { taskGistAsk } from "../../src/gists.ts";
import { saysNothing, thingNamesPrompt, type ThingWork } from "../../src/thing-names.ts";
import { thingsOf } from "../../src/things.ts";
import { readWaits, waitPrompt, type WaitSaid } from "../../src/wait-words.ts";

export async function wordsFor(onHand: OnHand, ask: (prompt: string) => Promise<string>): Promise<OnHand> {
  const old = onHand.things!;
  // A home from before D1259's last part sent the wait's own words as `what`.
  const tasks: TaskCard[] = onHand.tasks.map((c) => (c.truth?.wait?.what && !c.truth.wait.says ? { ...c, truth: { ...c.truth, wait: { ...c.truth.wait, what: undefined, says: c.truth.wait.what } } } : c));
  const card = (id: string) => tasks.find((c) => c.taskId === id);
  const some = async <T>(f: () => Promise<T>, none: T): Promise<T> => f().catch(() => none);

  const said = new Map<string, WaitSaid>();
  const reasons = [...new Set(tasks.flatMap((c) => (["waiting", "stopped"].includes(c.truth?.state ?? "") && c.truth?.wait?.says ? [c.truth.wait.says] : [])))];
  for (let n = 0; n < reasons.length; n += 12) {
    const some12 = reasons.slice(n, n + 12);
    (await some(async () => readWaits(await ask(waitPrompt(some12)), some12.length), [])).forEach((w, i) => w && said.set(some12[i]!, w));
  }

  const sentences = new Map<string, string[][]>();
  const gist = taskGistAsk(async (prompt) => ({ text: await ask(prompt) }));
  for (const c of tasks) {
    const q = c.pendingDecision?.question;
    if (!q || nameWidth(q) <= ASK_MAX) continue;
    const got = await some(() => gist({ title: c.title, report: `needs_input\n${q}`, lang: /\p{Script=Han}/u.test(q) ? "zh" : "en", asks: [q] }), undefined);
    if (got?.asks) sentences.set(c.taskId, got.asks);
  }

  const names = new Map<string, string>();
  const due: ThingWork[] = [];
  const seen: string[] = [];
  for (const t of [...old.list].sort((a, b) => a.askedAt.localeCompare(b.askedAt))) {
    const c = t.main ? card(t.main) : undefined;
    const twice = seen.some((n) => sameName(n, t.name));
    seen.push(t.name);
    if (t.auto || !t.main || t.state === "done" || !(twice || saysNothing(t.name, c?.projectName) || nameWidth(t.name) > TASK_NAME_MAX)) continue;
    due.push({ id: t.main, title: c?.title ?? t.name, ...(c?.gist ? { does: c.gist.text } : {}) });
  }
  for (let n = 0; n < due.length; n += 12) {
    const works = due.slice(n, n + 12);
    const taken = [...old.list.map((t) => t.name), ...names.values()];
    const rows = await some(async () => (JSON.parse(/\{[\s\S]*\}/.exec(await ask(thingNamesPrompt(works, taken)))?.[0] ?? "") as { rows?: Record<string, unknown> }).rows ?? {}, {} as Record<string, unknown>);
    for (const w of works) {
      const name = typeof rows[w.id] === "string" && !/#\s?\d|\bPR\b|\d{4,}/i.test(rows[w.id] as string) ? cleanName(rows[w.id] as string, w.title) : undefined;
      if (name && ![...taken, ...names.values()].some((x) => sameName(x, name))) names.set(w.id, name);
    }
  }

  const view = (id: string) => old.list.find((t) => t.id === id);
  const things = thingsOf({
    tasks: tasks.map((c) => (names.has(c.taskId) ? { ...c, name: names.get(c.taskId)!, was: [c.name || c.title, ...(c.was ?? [])] } : c)),
    truth: onHand.truth!,
    day: new Date().toISOString().slice(0, 10),
    card: (id) => card(id) ?? ((t) => (t ? { persona: t.persona, title: t.name, attention: t.workDone ? "done" : "working" } : undefined) as never)(old.list.find((t) => t.main === id)),
    links: {
      of: (id) => card(id)?.thing ?? id,
      mainOf: (id) => view(id)?.main,
      openedAt: (id) => card(id)?.openedAt ?? old.list.find((t) => t.main === id)?.askedAt,
      auto: (keepId) => ((t) => (t ? { title: t.name } : undefined))(old.list.find((t) => t.auto === keepId)) as never,
      followed: () => undefined,
      apart: (id) => !!view(id)?.apart,
      via: (id) => old.list.find((t) => t.main === id)?.via?.auto,
    },
    aside: (id) => !!old.list.find((t) => t.tasks.includes(id))?.wait?.aside,
    theirs: (id) => ((c) => !!c?.gist?.person || !!said.get(c?.truth?.wait?.says ?? "")?.person)(card(id)),
    say: (w) => said.get(w),
    asks: (id) => sentences.get(id),
    given: (id) => names.get(id),
  });
  return { ...onHand, tasks, things: { ...things, list: things.list.map((t) => ({ ...t, doneToday: view(t.id)?.doneToday })), counts: { ...things.counts, done_today: old.counts.done_today }, ...(old.back ? { back: old.back } : {}) } };
}
