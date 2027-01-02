// Is an event that was acknowledged ever lost when the writer is killed? A writer appends (1 to 60 events a transaction)
// and says each number after its append returned; it is killed at a random moment; the next one opens the same store,
// which must hold every number that was said, without a gap, each with its own words. (A kill, not a power cut.)
//
//   bun kill.ts <store> <dir> <times> [--fsync]
import { rmSync } from "node:fs";
import { openStore, type Ev, type Name } from "./stores.ts";

const [a, b, c, ...flags] = process.argv.slice(2);
const lib = process.env.HAWDB_LIB || undefined;
const words = (seq: number) => JSON.stringify({ text: `event ${seq} ${"x".repeat((seq * 37) % 900)}` });
const ev = (seq: number): Ev => ({ seq, ts: new Date(1.8e12 + seq).toISOString(), persona: "default", stream: seq % 3 ? "channel" : `task:t${seq % 5}`, origin: "user", kind: seq % 4 ? "user_msg" : "task_event", body: words(seq), supersedes: null });
if (a === "write") {
  const s = await openStore(b as Name, { dir: c!, search: false, fsync: flags.includes("--fsync"), lib });
  let head = s.head();
  const say = Bun.stdout.writer();
  say.write("up\n");
  say.flush();
  for (;;) {
    const n = 1 + Math.floor(Math.random() ** 3 * 60);
    s.append(Array.from({ length: n }, (_, i) => ev(head + 1 + i)));
    head += n;
    say.write(`${head}\n`);
    say.flush();
  }
}
const [name, dir, times] = [a as Name, b!, Number(c)];
rmSync(dir, { recursive: true, force: true });
let said = 0, lost = 0, gaps = 0, wrong = 0, failed = 0, killed = 0, ahead = 0;
const opens: number[] = [];
const errors = new Set<string>();
for (let i = 0; i < times; i++) {
  const p = Bun.spawn([process.execPath, import.meta.path, "write", name, dir, ...flags], { stdout: "pipe", stderr: "pipe", env: process.env });
  let up = false;
  let buf = "";
  const after = 60 + Math.random() ** 2 * 1800;
  const dec = new TextDecoder();
  for await (const chunk of p.stdout) {
    buf += dec.decode(chunk, { stream: true });
    const whole = buf.split("\n");
    buf = whole.pop()!;
    if (!up && whole.includes("up")) (up = true), setTimeout(() => p.kill(9), after);
    const nums = whole.filter((l) => l !== "up").map(Number);
    if (nums.length) said = nums.at(-1)!;
  }
  await p.exited;
  if (p.signalCode === "SIGKILL") killed++;
  else errors.add((await new Response(p.stderr).text()).split("\n").filter((l) => /rror: /.test(l))[0]?.slice(0, 200) ?? `exit ${p.exitCode}`);
  let s: Awaited<ReturnType<typeof openStore>> | undefined;
  try {
    const t = performance.now();
    s = await openStore(name, { dir, search: false, fsync: false, lib });
    const head = s.head();
    opens.push(performance.now() - t);
    if (head < said) (lost++, errors.add(`said ${said}, holds ${head}`));
    if (head > said) ahead++;
    const from = Math.max(0, head - 3000);
    const got = s.since(from, 3000);
    if (got.length !== head - from || got.some((e, j) => e.seq !== from + 1 + j)) gaps++;
    if (got.some((e) => e.body !== words(e.seq))) wrong++;
    if (head < said) said = head;
  } catch (err) {
    failed++;
    errors.add((err as Error).message.slice(0, 200));
  } finally {
    s?.close(); // left open after a refusal, it made every later open fail too
  }
}
opens.sort((x, y) => x - y);
console.log(JSON.stringify({ phase: "kill", store: name, flags, times, killed, events: said, acknowledgedLost: lost, gaps, wrongWords: wrong, wouldNotOpen: failed, aheadOfWhatWasSaid: ahead, openMs: { p50: Math.round(opens[opens.length >> 1] ?? 0), max: Math.round(opens.at(-1) ?? 0) }, errors: [...errors].slice(0, 5) }));
process.exit(0);
