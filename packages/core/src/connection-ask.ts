// D1134: a task's own write in one of the person's connections (a mail with the file it made), on one
// card. The task says what goes out; Ducter fetches the files it names from its computer into the
// home's store at that moment, writes who it goes to and its exact words on the card from the input
// itself, and on the person's Go runs that very write once and tells the task what came of it. The
// incident it comes from (2026-12-24): a task that could only read the mailbox handed its reply back,
// the partner had no way to put a file on a mail, and the letter went out through the browser.
// Who judges what (principle 21): the model says what to send and why; code reads who and what from
// the input, keeps the files that were on the card, and sends nothing without the person's own Go.
import type { Bodies } from "@ducter/protocol";
import type { CoreApi, LogStore, WriteAsked, WriteChecked } from "@ducter/protocol/src/internal.ts";
import { heldWords, moreAsk } from "@ducter/protocol/src/write-told.ts";
import type { MediaRef } from "@ducter/protocol/src/media.ts";
import { BRING_LIMITS } from "@ducter/protocol/src/bring-files.ts";
import { FILE_REF, FILES_MAX, fileSpots, mapFiles } from "@ducter/protocol/src/connection-files.ts";
import { type GoesLang, goesOut, goesText } from "@ducter/protocol/src/goes-out.ts";
import { causeOf } from "./cause.ts";
import { jsonArg, jsonText } from "@ducter/protocol/src/tool-schema.ts";
import type { BringCall } from "./bring-files.ts";
import type { ConnectionsStore } from "./connections.ts";
import type { CoreMcpHub } from "./mcp.ts";
import type { Decisions } from "./decisions.ts";
import type { CoreRegistry } from "./registry.ts";

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const clip = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
/** More than this isn't read on a card: it goes as a file. */
const WORDS_MAX = 6000;
/** A card's question as the words of a done line: its question mark (and a closing 吗) dropped. */
const doneWords = (q: string) => q.trim().replace(/[?？]+$/u, "").replace(/(吗|么|嘛)$/u, "").trim();
/** With files it never runs without its card: what was found, without the go. */
const without = ({ covered: _c, ...g }: WriteChecked): WriteChecked => g;

export function createConnectionAsk(o: {
  log: LogStore;
  mcp: CoreMcpHub;
  decisions: Decisions;
  tasks: CoreRegistry;
  connections: ConnectionsStore;
  /** D1301 (#1054): Without asking for writes, the partner's own function: a task's write gets the same answer. */
  writeGoes?: () => CoreApi["writeGoes"];
  /** D1301: this task is a round of an Auto whose words live in a file others may change: not vouched for as the person's. */
  shared?: (taskId: string) => boolean;
  /** Whether the person's calendar has its own cards here (D222): those changes are the partner's. */
  calendars: () => boolean;
  media: () => { put(bytes: Uint8Array, o?: { name?: string; from?: { taskId: string }; files?: boolean }): MediaRef; get(id: string): MediaRef | undefined } | undefined;
  /** Reads a file on the task's own computer. */
  call: BringCall;
  lang: () => string;
  send: (taskId: string, text: string) => Promise<unknown>;
}): { stop(): void } {
  const { log, tasks, decisions, connections } = o;
  const lang = () => o.lang() as GoesLang;

  /**
   * D1301: the run a task's write belongs to: the message of theirs that started the task, so two tasks it
   * started share one brake; or their own last words since: in the task, sent from one of their apps (the
   * Log's origin and the app's own id for the message say so; what a task writes of itself never does), or in the
   * conversation and passed on to it by the partner (sent_on, which only carrying their message writes; a note
   * of the partner's own is no word of theirs). No record of what started it: their newest message before it,
   * which only ever counts more.
   */
  const runOf = (taskId: string): number | undefined => {
    const all = { stream: `task:${taskId}`, fromSeq: 0, limit: Number.MAX_SAFE_INTEGER };
    const theirs = log.read({ ...all, kinds: ["task_event"], lines: true }).filter((e) => e.origin === "user" && (e.body as Bodies["task_event"]).role === "user" && !!(e.body as Bodies["task_event"]).clientId);
    const passed = log.read({ fromSeq: 0, limit: Number.MAX_SAFE_INTEGER, kinds: ["sent_on"] }).map((e) => e.body as Bodies["sent_on"]).filter((b) => b.taskId === taskId).map((b) => b.msgSeq);
    const open = log.read({ ...all, kinds: ["task_open"] })[0];
    if (!open) return undefined;
    const cause = causeOf(log, taskId);
    const began = cause && "said" in cause ? Math.max(...cause.said) : cause && ("own" in cause || "routine" in cause) ? open.seq : (log.read({ beforeSeq: open.seq, kinds: ["user_msg"], limit: 1 })[0]?.seq ?? open.seq);
    return Math.max(began, theirs.at(-1)?.seq ?? 0, ...passed);
  };

  /** The files the input names, brought into the home's store as they are now; the input names those. */
  async function takeFiles(taskId: string, device: string, input: unknown): Promise<{ input: unknown } | { error: string }> {
    const store = o.media();
    const took = new Map<string, string>();
    let total = 0;
    for (const s of fileSpots(input)) {
      if (took.has(s.ref)) continue;
      if (store?.get(s.ref)) {
        took.set(s.ref, s.ref);
        continue;
      }
      if (!store) return { error: "the home's file store isn't ready" };
      const looks = ((await o.call(device, "files_look", { paths: [s.ref] }, 30_000)) as { looks?: ({ ok: true; item: { path: string; name: string; kind: string; bytes: number } } | { ok: false; why: string })[] })?.looks ?? [];
      const l = looks[0];
      if (!l?.ok) return { error: `${s.ref}: ${l?.why ?? "not found"}` };
      if (l.item.kind === "dir") return { error: `${s.ref} is a folder: name one file` };
      total += l.item.bytes;
      if (total > FILES_MAX || l.item.bytes > BRING_LIMITS.bytes) return { error: `the files are over ${FILES_MAX / 1024 / 1024} MB together, more than a message carries` };
      const r = (await o.call(device, "files_pack", { path: l.item.path }, 5 * 60_000)) as { name?: string; data?: string };
      took.set(s.ref, store.put(new Uint8Array(Buffer.from(String(r?.data ?? ""), "base64")), { name: String(r?.name || l.item.name), from: { taskId }, files: true }).id);
    }
    return { input: mapFiles(input, (s) => FILE_REF + took.get(s.ref)) };
  }

  o.mcp.registerWhen(
    "task",
    "connection_ask",
    "Send, change or delete something in a connection shared with this task (reply to a mail, post a message). Give the whole action; the user sees who it goes to, its exact words and its files on one card, and on their Go Ducter does it, once, and tells you what came of it. Use it instead of a browser whenever a connection has the action. A file: write \"ducter-file:<its full path here>\" where the action wants the file's base64 content. Calling again replaces your card that is still open.",
    {
      type: "object",
      properties: {
        connection: { type: "string" },
        action: { type: "string", description: "The write action's id, from connection_search" },
        input: jsonText("The action's whole input, as its guide says, final words included"),
        account: { type: "string", description: "Optional named account inside the connection" },
        question: { type: "string", description: "The card's one question, in the user's language: what goes out, to whom, why now. Don't repeat the text; it is shown" },
        goLabel: { type: "string", description: "What Go does, short, in the user's language: 发给 Lina / Send to Lina" },
      },
      required: ["connection", "action", "input", "question", "goLabel"],
    },
    async (a, ctx) => {
      const taskId = ctx.taskId!;
      const card = tasks.get(taskId);
      if (!card) throw new Error("this task isn't known to Ducter");
      const who = { role: "task", taskId } as const;
      const key = str(a.connection), action = str(a.action), question = str(a.question), goLabel = str(a.goLabel), account = str(a.account) || undefined;
      if (!action || !question || !goLabel) return "connection_ask needs connection, action, input, question and goLabel.";
      const c = connections.list(who).find((x) => x.id === key || x.name === key);
      if (!c?.granted) return `${key || "That connection"} isn't shared with this task. Tell the partner what you need it for (report_to_main).`;
      let input: unknown;
      try {
        input = jsonArg(a.input, "input") ?? {};
      } catch (err) {
        return (err as Error).message;
      }
      if ((await connections.classify(c.id, action)) === "read") return `${action} only reads: call connection_read.`;
      if (/^googlecalendar\./i.test(action) && o.calendars()) return "Calendar changes have their own card, which the partner makes: say what to change in your report.";
      const wrong = await connections.inputProblem?.(c.id, action, input);
      if (wrong) return wrong;
      let files: { input: unknown } | { error: string };
      try {
        files = await takeFiles(taskId, (card.place as { device?: string } | undefined)?.device || "local", input);
      } catch (err) {
        files = { error: `the file couldn't be read (${clip((err as Error).message, 160)})` };
      }
      if ("error" in files) return `Nothing was put on a card: ${files.error}.`;
      // D1301 (#1054): what the person let go without asking runs now, by the partner's own rules. A task
      // that started from others' words (D780) never writes without a card; a file always goes on one.
      const wg = o.writeGoes?.();
      const run = runOf(taskId);
      const asked: WriteAsked = { connection: c.id, action, ...(account ? { account } : {}), input: files.input, own: !card.untrusted && !o.shared?.(taskId) && run !== undefined, ...(run !== undefined ? { run } : {}), taskId };
      const what = doneWords(question) || goLabel;
      const g: Awaited<ReturnType<NonNullable<CoreApi["writeGoes"]>["attempt"]>> = !wg ? {} : fileSpots(files.input).length ? without(await wg.check(asked)) : await wg.attempt(asked, what);
      if (g.ran?.ok && g.ran.unsure) return `Sent: Ducter ran ${action} on ${c.name}, once, with no card: the user lets this one go. What came of it isn't sure: ${clip(JSON.stringify(g.ran.result), 1000)}\nLook with connection_read, and say in your report what you found.`;
      if (g.ran?.ok) return `Done: Ducter ran ${action} on ${c.name}, once. The user lets this one go without asking, so there was no card. Go on, and say in your report what you wrote.\nIt answered: ${clip(JSON.stringify(g.ran.result), 2000)}`;
      if (g.held === "stopped") return "Paused: this task wrote many already, and whether it goes on is the user's to say on the card that is open. Nothing was written and no card was made. Write nothing more here until they say so.";
      const held = g.ran ? (g.ran.lost ? "lost" : "failed") : g.held === "failed" || g.held === "lost" ? g.held : undefined;
      const pause = g.held === "burst" && g.more ? moreAsk(o.lang() as never, { more: g.more, where: g.where, wrote: g.wrote ?? [], next: what }) : undefined;
      const shown = pause?.question ?? `${held ? heldWords(o.lang() as never, held, c.name) : ""}${question}`;
      const goes = goesOut(files.input, lang(), account);
      const full = goesText(goes, lang());
      if (full.length > WORDS_MAX) return `That is ${full.length} characters, more than anyone reads on a card. Shorten it, or attach the long part as a file.`;
      const decisionId = "d_" + crypto.randomUUID().replaceAll("-", "").slice(0, 10);
      // Its own card still open is the draft before this one; a run's pause is a question of its own, and stays.
      for (const id of decisions.pendingOf(taskId)) if (((w) => w && !w.more)(decisions.get(id)?.write)) decisions.close(id);
      const staged = connections.stage(c.id, action, files.input, decisionId, account, { wake: "none", taskId, ...(g.run !== undefined ? { run: g.run } : {}), ...(g.more ? { more: true } : {}) });
      if (!staged.ok) return staged.error;
      const body: Bodies["report"] = {
        taskId,
        state: "needs_input",
        summary: clip(shown, 600),
        questions: [{ id: "connection-ask", text: `${shown}\n\n${full}`, default: pause?.goLabel ?? goLabel, blocking: true, reversible: false, write: { ...staged.write, decisionId, ask: shown, goes, ...(g.always ? { always: g.always } : {}), ...(g.more ? { more: g.more } : {}) } }],
        evidence: [],
        ...(staged.media ? { media: staged.media } : {}),
      };
      log.append({ persona: card.persona, stream: `task:${taskId}`, origin: "task", kind: "report", body });
      tasks.setState(taskId, "needs_you", (card.residency as never) ?? "hot");
      return `The user has it on a card${staged.media ? ` with ${staged.media.map((m) => m.name).join(", ")}` : ""}. Nothing has been sent. End your turn now (no report needed); Ducter does it on their Go and tells you. Don't send it another way.`;
    },
    // Listed like connection_read, before anything is shared: an agent reads its tools once, at its
    // start, and the partner may share the mailbox after. What isn't shared is refused above.
    () => connections.list({ role: "partner" }).some((x) => x.source !== "public"),
  );

  const outcome = (b: Bodies["connection_call"]): string => {
    const what = `${b.action} on ${b.connection}`;
    if (b.state === "done" && b.unsure) return `The user said Go, and Ducter ran ${what}, once: ${clip(b.summary, 300)}. Look first with connection_read, and ask again only for what isn't there.${b.goesOn ? " Their Go also lets the rest of these go without a card: if more are left, call connection_ask for each now." : ""}`;
    if (b.state === "done") return `The user said Go and it went out: Ducter ran ${what}, once${b.summary ? ` (${clip(b.summary, 200)})` : ""}. Don't send it again, here or any other way.${b.goesOn ? " Their Go also lets the rest of these go without a card: if more are left, call connection_ask for each now." : ""} Carry on, and report.`;
    if (b.lost) return `The user said Go, and Ducter ran ${what}, but no answer came back (${clip(b.error, 160)}): it may or may not have gone out. Look first with connection_read (the sent mail, the thread). Ask again only if it isn't there, and say so on the card.`;
    return `The user said Go, but it didn't go out: ${what} answered "${clip(b.error, 300)}". Fix what it says and call connection_ask again; the user sees the new card. If the connection can't do it, say so in your report and ask before you use any other way.`;
  };
  let stopped = false;
  const tell = async (taskId: string, text: string) => {
    // Right after a restart the runner isn't up yet.
    for (let i = 0; i < 12 && !stopped; i++) {
      try {
        return void (await o.send(taskId, text));
      } catch (err) {
        if (i === 11) console.warn(`[connection-ask] ${taskId} didn't hear what came of its write: ${(err as Error).message}`);
        await Bun.sleep(Math.min(500 * 2 ** i, 10_000));
      }
    }
  };
  const off = log.subscribe((e) => {
    if (e.kind !== "connection_call") return;
    const b = e.body as Bodies["connection_call"];
    if (b.staged && b.taskId && (b.state === "done" || b.state === "failed")) void tell(b.taskId, outcome(b));
  });
  connections.recoverTaskWrites?.();
  return { stop: () => ((stopped = true), off()) };
}
