// D1134: a task's own write in the person's connection, with a file from its computer, on one card,
// through the real core. The incident (2026-12-24): a letter written on another computer couldn't go
// out through the mailbox the task was reading, and went out through the browser instead.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies } from "@ducter/protocol";
import { bringLook, bringPack } from "@ducter/runner/src/bring-files.ts";
import { goesOut, goesText } from "@ducter/protocol/src/goes-out.ts";
import { startCore, type Core } from "../src/core.ts";
import { fakeOpenConnector, type FakeServer } from "./fake-mcp.ts";
import { tempDir } from "./helpers.ts";

const LETTER = "%PDF-1.4\nthe letter\n%%EOF\n";
let td: ReturnType<typeof tempDir>, home: string, core: Core, oc: FakeServer;
let ran: Record<string, unknown>[], sends: { taskId: string; text: string; opts?: object }[], fail: string | undefined;

beforeEach(async () => {
  td = tempDir();
  home = mkdtempSync(join(tmpdir(), "ducter-ask-"));
  mkdirSync(join(home, "out"));
  mkdirSync(join(home, ".ssh"));
  writeFileSync(join(home, "out/letter.pdf"), LETTER);
  writeFileSync(join(home, ".ssh/id_ed25519"), "not a key");
  (ran = []), (sends = []), (fail = undefined);
  oc = fakeOpenConnector(
    [
      { id: "gmail.search_threads", operationType: "read" as const, run: () => ({ threads: [] }) },
      {
        id: "gmail.reply_to_thread",
        operationType: "write" as const,
        run: (a: Record<string, unknown>) => {
          ran.push(a);
          if (fail) return { ok: false, error: { code: "refused", message: fail } };
          return { id: "m1" };
        },
      },
    ],
    "oct_test",
  );
  await start();
  expect((await core.connections!.add({ url: oc.url, token: "oct_test", name: "Mail" })).ok).toBe(true);
  core.log.append({ stream: "task:t1", origin: "partner", kind: "task_open", body: { taskId: "t1", title: "Write the letter", project: "", place: { kind: "none", device: "w1" } as never, harness: "codex", brief: "Write it and send it." } });
});
afterEach(async () => {
  await core.stop();
  oc.stop();
  td.cleanup();
  rmSync(home, { recursive: true, force: true });
});

async function start() {
  const workers = [{ id: "w1", name: "MacBook", online: true }];
  core = startCore({
    dataDir: td.dir,
    port: 0,
    push: false,
    browser: false,
    newTaskComputers: { homeName: () => "hel", nameOf: () => "MacBook", workers: () => workers, folderInfo: async () => ({ exists: false }) } as never,
    async bringCall(device, op, args) {
      if (device !== "w1") throw new Error("nothing there");
      const a = args as { paths?: string[]; path?: string };
      if (op === "files_look") return { looks: (a.paths ?? []).map((p) => bringLook(p, { home })) };
      const f = bringPack(String(a.path), { home });
      return { name: f.name, data: Buffer.from(f.bytes).toString("base64") };
    },
  });
  core.setRunner({ send: async (taskId: string, text: string, _m?: string, _f?: string, _c?: string, _a?: unknown, opts?: object) => void sends.push({ taskId, text, ...(opts ? { opts } : {}) }) } as never);
}
const input = (file = "~/out/letter.pdf", over: object = {}) => ({ threadId: "th1", to: ["prof@school.example"], cc: ["me@home.example"], body: "Dear Prof,\nThe letter is attached.", attachments: [{ name: "letter.pdf", mimeType: "application/pdf", contentBase64: `ducter-file:${file}` }], ...over });
const ask = (i: object = input(), over: object = {}) =>
  core.mcp.call({ role: "task", taskId: "t1" }, "connection_ask", { connection: "Mail", action: "gmail.reply_to_thread", input: JSON.stringify(i), question: "Send the letter to Prof?", goLabel: "Send to Prof", ...over }) as Promise<string>;
const cards = () => core.log.read({ kinds: ["decision"], limit: 1000 }).map((e) => e.body as Bodies["decision"]);
const calls = () => core.log.read({ kinds: ["connection_call"], limit: 1000 }).map((e) => e.body as Bodies["connection_call"]);
const until = async (ok: () => boolean) => {
  for (const end = Date.now() + 4000; Date.now() < end; await Bun.sleep(10)) if (ok()) return;
  throw new Error("timed out");
};
const share = () => core.connections!.grant("t1", "Mail");
const answer = (option: "go" | "hold", d = cards().at(-1)!) => core.decisions.decide(d.decisionId, option);

describe("a task's own write", () => {
  test("one card with who, the words and the file; Go sends those very bytes once and tells the task", async () => {
    share();
    expect(await ask()).toContain("on a card with letter.pdf");
    const [d] = cards();
    expect(d).toMatchObject({ taskId: "t1", goLabel: "Send to Prof", defaultOption: "hold", reversible: false, write: { connection: "Mail", action: "gmail.reply_to_thread" } });
    for (const w of ["prof@school.example", "me@home.example", "The letter is attached."]) expect(d.question).toContain(w);
    expect(d.write!.ask).toBe("Send the letter to Prof?");
    expect(d.write!.goes!.text).toBe("Dear Prof,\nThe letter is attached.");
    expect(d.defaultAt).toBeUndefined();
    expect(d.media?.map((m) => m.name)).toEqual(["letter.pdf"]);
    expect(ran).toEqual([]);
    // The file on the card is the one that goes, whatever the task does to its own copy after.
    writeFileSync(join(home, "out/letter.pdf"), "something else");
    answer("go");
    await until(() => sends.length > 0);
    expect(ran).toHaveLength(1);
    const sent = (ran[0].input ?? ran[0]) as { attachments: { contentBase64: string }[] };
    expect(Buffer.from(sent.attachments[0].contentBase64, "base64").toString()).toBe(LETTER);
    expect(sends).toHaveLength(1);
    expect(sends[0].text).toContain("it went out");
    expect(sends[0].opts).toEqual({ cause: "answer", answer: true }); // D1155: their tap's answer: a task they had stopped goes on with it
    // The Log keeps the reference, never the bytes.
    expect(JSON.stringify(calls())).not.toContain(Buffer.from(LETTER).toString("base64").slice(0, 20));
  });

  test("Hold sends nothing and the task is told not to go another way", async () => {
    share();
    await ask();
    answer("hold");
    await until(() => sends.length > 0);
    expect(sends[0].text).toContain("Nothing went out");
    expect(ran).toEqual([]);
  });

  test("the service refuses: the task hears why and may ask again", async () => {
    share();
    fail = "attachment too large";
    await ask();
    answer("go");
    await until(() => sends.length > 0);
    expect(sends[0].text).toContain("didn't go out");
    expect(calls().at(-1)).toMatchObject({ state: "failed" });
    expect(calls().at(-1)!.lost).toBeUndefined();
  });

  test("a new draft closes the one before it", async () => {
    share();
    await ask();
    await ask(input(undefined, { body: "Shorter." }));
    expect(core.decisions.pendingOf("t1")).toEqual([cards().at(-1)!.decisionId]);
    expect(cards()).toHaveLength(2);
  });

  test("no card: not shared, a key file, a file that isn't there, a field that wants an address, a read", async () => {
    expect(await ask()).toContain("isn't shared with this task");
    share();
    expect(await ask(input("~/.ssh/id_ed25519"))).toContain("Nothing was put on a card");
    expect(await ask(input("~/out/none.pdf"))).toContain("Nothing was put on a card");
    expect(await ask({ to: "a@b.example", body: "x", fileUrl: "ducter-file:~/out/letter.pdf" })).toContain("puts no file online");
    expect(await ask(input(undefined, { attachments: [{ filename: "letter.pdf", contentBase64: "~/out/letter.pdf" }] }))).toContain("only Ducter puts that in");
    expect(await ask({}, { action: "gmail.search_threads" })).toContain("connection_read");
    expect(cards()).toEqual([]);
  });

  test("a restart while it ran: never run again, the task is told to look first", async () => {
    share();
    await ask();
    const d = cards()[0];
    await core.stop();
    const { openLog } = await import("../src/log.ts");
    const log = openLog({ path: join(td.dir, "ducter.db"), persona: "default" });
    log.append({ stream: "task:t1", origin: "user", kind: "decision_resolved", body: { decisionId: d.decisionId, option: "go", by: "user" } as never });
    log.close();
    await start();
    await until(() => sends.some((s) => s.text.includes("may or may not have gone out")));
    // What it was shared still stands.
    expect(core.connections!.list({ role: "task", taskId: "t1" }).find((c) => c.name === "Mail")?.granted).toBe(true);
    expect(ran).toEqual([]);
    expect(calls().at(-1)).toMatchObject({ state: "failed", lost: true, taskId: "t1" });
  });
});

test("the card's words: who first, then the subject, then the message as it is", () => {
  expect(goesText(goesOut({ threadId: "th1", subject: "Hi", body: "Line one\nLine two", to: "a@b.example", replyAll: true }, "zh"), "zh")).toBe("收件人：a@b.example\n主题：Hi\nreplyAll：true\n\nLine one\nLine two");
});
