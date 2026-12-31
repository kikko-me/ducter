// One place says for every file of the home what it is (move-state.ts), and looking into a backup lays open only what is known to be
// the person's own. This walks what Ducter's code writes in its folder, by the code itself: a new name nobody has answered for fails here.
import { expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startCore } from "../src/core.ts";
import { FROM, isNewHome, isTransient, KEYS, LISTS, NOT_CARRIED, theirsIn, whatIs, WORK } from "../src/move-state.ts";

const PACKAGES = join(import.meta.dir, "../..");
const text = new Map(["core", "cli", "partner", "runner", "protocol"].flatMap((p) => (readdirSync(join(PACKAGES, p, "src"), { recursive: true }) as string[]).filter((f) => f.endsWith(".ts")).map((f) => [`${p}/${f}`, readFileSync(join(PACKAGES, p, "src", f), "utf8")] as const)));
const said = (n: string) => [NOT_CARRIED, WORK, KEYS, LISTS].some((x) => x.has(n)) || isTransient(n) || ["apps", "autos", FROM].includes(n);

test("every name the code puts in the data folder has an answer", () => {
  const consts = new Map<string, string[]>();
  for (const t of text.values()) for (const m of t.matchAll(/const ([A-Z][A-Z0-9_]+)(?:: string)? = "([^"\n]+)"/g)) consts.set(m[1]!, [...(consts.get(m[1]!) ?? []), m[2]!]);
  const found = new Map<string, string>();
  for (const [f, t] of text)
    for (const m of t.matchAll(/(?:join|resolve)\(\s*(?:[\w!?]+\.)*dataDir!?,\s*(?:"([^"]+)"|([A-Z][A-Z0-9_]+))/g)) for (const n of m[1] ? [m[1]] : ([...t.matchAll(new RegExp(`const ${m[2]}(?:: string)? = "([^"\n]+)"`, "g"))].map((x) => x[1]!).concat(consts.get(m[2]!) ?? [`? ${m[2]}`]).slice(0, t.includes(`const ${m[2]} = "`) ? 1 : undefined))) found.set(n.split("/")[0]!, f);
  // Where an agent is asked one thing, by the name it is given (judge.ts).
  for (const [f, t] of text) for (const m of t.matchAll(/\bdir: "([a-z-]+)"/g)) if (m[1] !== "up") found.set(m[1]!, f);
  // Fewer: this doesn't read the code any more as it is written.
  expect(found.size).toBeGreaterThan(110);
  expect([...found].filter(([n]) => !said(n)).map(([n, f]) => `${n} (${f}): say in move-state.ts what it is`)).toEqual([]);
});

test("a home that ran has nothing in it nobody has answered for", async () => {
  const dir = mkdtempSync(join(tmpdir(), "home-files-"));
  const core = startCore({ dataDir: dir, port: 0, batchMs: 5 });
  try {
    core.media.put(Buffer.from("made up"), { name: "a.txt", sent: true });
    await Bun.sleep(100);
    expect(readdirSync(dir).filter((n) => !said(n) && !/\.db(-\w+)?$/.test(n))).toEqual([]);
    rmSync(join(dir, "media"), { recursive: true });
    // Its page was opened, as it is by whoever puts a backup back here.
    const ws = new WebSocket(`ws://127.0.0.1:${core.port}/ws`);
    await new Promise((r) => (ws.onopen = r));
    ws.send(JSON.stringify({ t: "hello", client: "web", locale: "zh-CN" }));
    expect((await fetch(`http://127.0.0.1:${core.port}/api/me`)).ok).toBe(true);
    await Bun.sleep(100);
    ws.close();
    writeFileSync(join(dir, "going.json"), '{"version":1,"tasks":{}}'); // its first round of looking, minutes later
    expect(readdirSync(dir)).toEqual(expect.arrayContaining(["settings.json", "push.json"]));
    expect([theirsIn(dir), isNewHome(dir)]).toEqual([[], true]); // all of it is Ducter's own doing: nothing a restore would have to keep
  } finally {
    await core.stop();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);

test("what a file is: only what is known to be the person's own is that, wherever it lies", () => {
  const all = (p: string) => [whatIs(p), whatIs(`${FROM}/${p}`)];
  for (const p of ["media/a.jpg", "media/named/0123/thesis.md", "evidence/t/report.md", "snapshots/t/copy/x", "saved-work/w/changes.diff", "media-in/files/f/a.pdf", "apps/trip/data.json", "autos/tidy/SKILL.md"]) expect([p, ...all(p)]).toEqual([p, "content", "content"]);
  for (const p of ["channels.json", "home-key.pem", "apns.json", "keys.env", "media/.key", "apps/.icon-key", "partners/w/keys.env", "plugin-state/x/token.json"]) expect([p, ...all(p)]).toEqual([p, "keys", "keys"]);
  for (const p of ["settings.json", "projects.json"]) expect([p, ...all(p)]).toEqual([p, "list", "list"]);
  expect([whatIs("saved/sites.json"), whatIs("saved/me.enc"), whatIs(`${FROM}/keys (2026-12-01, 1).env`), whatIs("new-thing.json"), whatIs("notes.txt"), whatIs("media"), whatIs("apps/loose.json")]).toEqual(["saved", "saved", "keys", undefined, undefined, undefined, undefined]);
});

test("a name ending like a program's own is somebody's unless it is known", () => {
  for (const n of ["ducter.log", "app.log.1", "settings.json.tmp", "channels.json.4711.tmp", "backup.lock", "ducter.db-wal"]) expect([n, isTransient(n)]).toEqual([n, true]);
  for (const n of ["notes.log", "odd.tmp", "yarn.lock"]) expect([n, isTransient(n)]).toEqual([n, false]);
});
