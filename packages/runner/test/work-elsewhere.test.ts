// D1306: a task's own work on another of the person's computers, over ssh: it hears once where its files go there, and what it put
// beside that is counted by its id. Nothing here removes anything. Fake sessions, a folder of its own for a home.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessEvent, HarnessPort, HarnessSession } from "@ducter/protocol/src/internal.ts";
import { overloadedNote } from "../src/brief.ts";
import { createDiskBooks } from "../src/disk-account.ts";
import { createRunner, registerTaskTools } from "../src/index.ts";
import { ownPlaceThere, reaches, taskFolders } from "../src/work-elsewhere.ts";
import { createFakeCore, waitFor } from "./fake-core.ts";

let dir: string;
beforeEach(() => void (dir = realpathSync(mkdtempSync(join(tmpdir(), "ducter-elsewhere-")))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test("a command that reaches one of the person's computers, and the ones that only look like it", () => {
  const box = { id: "w1", name: "Bigbox", host: "big.local", scratch: "/d/scratch" };
  const other = { id: "w2", name: "hel" };
  const to = (c: string) => reaches(c, [box, other]).map((x) => x.id);
  for (const c of ["ssh bigbox 'make -j8'", "ssh -p 22 me@bigbox.tail1.ts.net ls", "cd x && rsync -a ./ bigbox:app/", "scp a.tgz me@big:/tmp", "/usr/bin/ssh -o BatchMode=yes big uname", "bash -c \"ssh bigbox ls\""]) expect([c, to(c)]).toEqual([c, ["w1"]]);
  expect(to("rsync -a bigbox:a hel:b")).toEqual(["w1", "w2"]);
  for (const c of ["ssh github.com", "git push bigbox main", "cat ~/.ssh/config | grep bigbox", "ssh bigboxes ls", "echo bigbox", "ssh-keygen -f bigbox"]) expect([c, to(c)]).toEqual([c, []]);
});

test("folders with a known task's id in their name are counted, and nothing else is: another id, half of one, two, a link, Ducter's own", async () => {
  const home = join(dir, "home");
  const data = join(home, ".ducter");
  const id = "calm-otter-lamp";
  const put = (n: string) => (mkdirSync(join(home, n), { recursive: true }), writeFileSync(join(home, n, "f"), "x".repeat(200_000)));
  for (const n of [`ducter-${id}`, id, `${id}x`, `x${id}`, "ducter-bold-otter-lamp", `${id}-and-abcd1234`, "app", `.ducter/scratch/${id}`, `ducter-data-${id}/data`]) put(n);
  symlinkSync(join(home, "app"), join(home, `link-${id}`));
  const r = await taskFolders(data, [id, "abcd1234", "app"], home);
  expect(r.map((x) => [x.task, x.path, x.bytes >= 200_000])).toEqual(expect.arrayContaining([[id, join(home, `ducter-${id}`), true], [id, join(home, id), true]]));
  expect(r.map((x) => x.path).sort()).toEqual([id, `ducter-${id}`, `ducter-data-${id}`].map((n) => join(home, n)).sort());
  // A data folder that lies in one of them is Ducter's: that folder isn't the task's.
  expect((await taskFolders(join(home, `ducter-data-${id}/data`), [id], home)).map((x) => x.path)).not.toContain(join(home, `ducter-data-${id}`));
  expect(await taskFolders(data, [], home)).toEqual([]);
  expect(existsSync(join(home, `ducter-${id}/f`))).toBe(true);
});

test("the account says them apart from scratch, and nothing of them goes", async () => {
  const b = createDiskBooks({ log: { head: () => 1, words: () => [], read: () => [] } as never, now: () => 0, over: () => true, ended: () => [], going: () => false, endedAt: () => 0, went: () => {} });
  const a = await b.account({ device: "w1", name: "box", sizes: [], outside: [{ task: "t1", path: "/home/me/ducter-t1", bytes: 5 * 1024 ** 3 }], rows: [] });
  expect([a.outside, a.scratch, a.goes, a.stays]).toEqual([[{ taskId: "t1", path: "/home/me/ducter-t1", bytes: 5 * 1024 ** 3 }], 0, [], []]);
});

test("the task hears once per computer, where it reads next; not when it knows, and again when it lost it", async () => {
  const sent: string[] = [];
  const q: HarnessEvent[] = [];
  let wake = () => {};
  let closed = false;
  const s: HarnessSession = {
    id: "s1", canSteer: true, busy: () => true, interrupt: async () => {}, close: async () => void ((closed = true), wake()),
    send: async (text: string) => void sent.push(text),
    async *events() {
      while (!closed) {
        while (q.length) yield q.shift()!;
        await new Promise<void>((r) => (wake = r));
      }
    },
  } as never;
  const core = createFakeCore(join(dir, "data"));
  registerTaskTools(core);
  const box = { id: "w1", name: "bigbox", online: true, scratch: "/srv/d/scratch" };
  (core as any).workers = { list: () => [box, { id: "w2", name: "old", online: true }, { id: "w3", name: "away", online: false, scratch: "/a" }], link: () => undefined };
  const runner = createRunner(core, { harness: { start: async () => s, available: async () => [] } as unknown as HarnessPort, newId: () => "tsk00001" });
  const { taskId } = await runner.openTask({ persona: "p1", title: "Build it", brief: "b" });
  await runner.whenStarted(taskId);
  let n = 0;
  const run = async (command: string, o: object = {}) => {
    const text = `step ${++n}`;
    q.push({ role: "tool", tool: { name: "Bash", input: { command }, output: "ok", ok: true }, ...o } as HarnessEvent, { role: "assistant", text } as HarnessEvent);
    wake();
    await waitFor(() => core.log.read({ stream: `task:${taskId}`, kinds: ["task_event"] }).some((e) => (e.body as { text?: string }).text === text), text);
  };
  const words = ownPlaceThere("bigbox", "/srv/d/scratch/tsk00001");
  const heard = () => sent.filter((x) => x.includes("has a folder of its own")).length;
  await run("bun test");
  await run("ssh old make"); // an older Ducter there doesn't say where
  await run("ssh away make");
  expect(heard()).toBe(0);
  await run("ssh bigbox 'mkdir -p ~/mine'");
  await run("ssh bigbox make");
  expect(sent.filter((x) => x === words)).toHaveLength(1);
  q.push({ role: "system", text: "compaction completed", raw: { kind: "compaction_ended", outcome: "completed", trigger: "auto" } } as HarnessEvent);
  await run("ssh bigbox ls /srv/d/scratch/tsk00001"); // it lost the words, and shows that it knows
  expect(heard()).toBe(1);
  q.push({ role: "system", text: "compaction completed", raw: { kind: "compaction_ended", outcome: "completed", trigger: "auto" } } as HarnessEvent);
  await run("ssh bigbox ls");
  expect(heard()).toBe(2);
  await runner.dispose();
});

test("the words: where, what becomes of it, no order; the overloaded computer's note says it too", () => {
  const t = ownPlaceThere("bigbox", "/srv/d/scratch/t1");
  expect(t).toContain("/srv/d/scratch/t1");
  expect(t.length).toBeLessThan(620);
  const hot = { name: "laptop", load: 58, cores: 8, free: [{ name: "bigbox", load: 6, cores: 72 }] };
  expect(overloadedNote(hot, [{ name: "bigbox", path: "/srv/d/scratch/t1" }])).toBe(`${overloadedNote(hot)} Over ssh, this task's own folder is /srv/d/scratch/t1 on bigbox: make it there and keep the task's files in it.`);
});
