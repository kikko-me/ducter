// How long a Ducter home takes to start on a big Log, and what it reads (D-PENDING-START, design/system.md).
//
//   bun scripts/start-lab.ts make <home> [scale] [--search]   a made-up Log in a new folder (1 = 750,000 events)
//   bun scripts/start-lab.ts run <home> [--reads] [--profile]  starts a home on it, asks it as an app does, stops it
//
// The home it starts has a made-up HOME, no memory, no agents on its PATH and its own port: it can reach nothing of yours.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { connect } from "../packages/cli/src/client.ts";

const [what, dir, ...rest] = process.argv.slice(2);

if (what === "child") {
  const { Database } = await import("bun:sqlite");
  interface Seen { n: number; rows: number; ms: number }
  const seen = new Map<string, Seen>();
  const t0 = performance.now();
  if (process.env.LAB_READS) {
    // Every read of the Log, by who asked for it: the first frames outside the Log itself.
    const real = Database.prototype.query;
    const wrapped = new WeakSet<object>();
    Database.prototype.query = function (this: InstanceType<typeof Database>, sql: string) {
      const st = real.call(this, sql) as unknown as Record<string, (...a: unknown[]) => unknown>;
      if (!wrapped.has(st) && /events/.test(sql)) {
        wrapped.add(st);
        const all = st.all!.bind(st);
        st.all = (...a: unknown[]) => {
          const t = performance.now();
          const out = all(...a) as unknown[];
          const ms = performance.now() - t;
          const who = (new Error().stack ?? "").split("\n").slice(2).filter((l) => !/core\/src\/log\.ts|partner-view\.ts|start-lab/.test(l)).slice(0, 2).map((l) => l.trim().replace(/^at /, "").replace(/\(?\S*\/packages\//, "(").replace(/:\d+\)?$/, ")")).join(" < ");
          const kinds = a.filter((x) => typeof x === "string" && /^[a-z_]+$/.test(x)).slice(0, 4).join(",");
          const k = `${who} [${kinds}]`;
          const s = seen.get(k) ?? { n: 0, rows: 0, ms: 0 };
          (s.n++, (s.rows += out.length), (s.ms += ms));
          seen.set(k, s);
          return out;
        };
      }
      return st as never;
    } as never;
  }
  // How long the loop is held, looked at every 20 ms.
  const holds: [number, number][] = [];
  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    if (now - last > 120) holds.push([Math.round(last - t0), Math.round(now - last - 20)]);
    last = now;
  }, 20);
  // Where the time goes, by whole stacks (packages/core/src/sampler.ts): start.folded beside the data.
  let sampled = () => {};
  const { sampleWhile, folded } = await import("../packages/core/src/sampler.ts");
  const samples = process.env.LAB_PROFILE ? sampleWhile(new Promise<void>((r) => (sampled = r))) : undefined;
  const { main } = await import("../packages/core/src/main.ts");
  await main();
  const up = performance.now() - t0;
  await Bun.sleep(Number(process.env.LAB_AFTER_MS ?? 6000));
  sampled();
  const got = await samples;
  if (got) writeFileSync(join(process.env.DUCTER_DATA_DIR!, "..", "start.folded"), folded(got.traces));
  const all = [...seen.entries()].sort((a, b) => b[1].ms - a[1].ms);
  const sum = all.reduce((s, [, x]) => ({ n: s.n + x.n, rows: s.rows + x.rows, ms: s.ms + x.ms }), { n: 0, rows: 0, ms: 0 });
  console.log(`LAB ${JSON.stringify({ up: Math.round(up), holds: holds.sort((a, b) => b[1] - a[1]).slice(0, 8), rssMb: Math.round(process.memoryUsage().rss / 1e6), ...(process.env.LAB_READS ? { reads: sum.n, rows: sum.rows, readMs: Math.round(sum.ms) } : {}) })}`);
  for (const [k, x] of all.slice(0, Number(process.env.LAB_TOP ?? 70))) console.log(`READ ${String(Math.round(x.ms)).padStart(6)} ms ${String(x.rows).padStart(8)} rows ${String(x.n).padStart(5)}x  ${k}`);
  process.exit(0);
}

if (!dir || (what !== "make" && what !== "run")) {
  console.log(readFileSync(import.meta.path, "utf8").split("\n").slice(0, 7).join("\n"));
  process.exit(1);
}
const home = resolve(dir);
const data = join(home, "data");

if (what === "make") {
  const { makeBigLog } = await import("../packages/core/test/fixtures/big-log.ts");
  mkdirSync(data, { recursive: true, mode: 0o700 });
  mkdirSync(join(home, "home"), { recursive: true });
  const t = performance.now();
  const made = makeBigLog({ path: join(data, "ducter.db"), scale: Number(rest.find((x) => /^[\d.]+$/.test(x)) ?? 1), search: rest.includes("--search"), say: (l) => console.log(l) });
  console.log(`${made.events} events, ${made.tasks} tasks in ${Math.round((performance.now() - t) / 1000)} s: ${data}`);
} else {
  if (!existsSync(join(data, "ducter.db"))) throw new Error(`no Log in ${data}`);
  const port = 7790 + Math.floor(Math.random() * 100);
  const env: Record<string, string> = {
    HOME: join(home, "home"),
    PATH: `${dirname(process.execPath)}:/usr/bin:/bin:/usr/sbin:/sbin`,
    DUCTER_DATA_DIR: data,
    DUCTER_PORT: String(port),
    DUCTER_HOST: "127.0.0.1",
    DUCTER_MEMORY: "off",
    DUCTER_BRIDGE: "off",
    DUCTER_OUTSIDE: "off",
    DUCTER_UPDATE_CHECK: "off",
    DUCTER_SAVED_KEY: "file",
    DUCTER_PUSH: "off",
    ...(process.env.LAB_AFTER_MS ? { LAB_AFTER_MS: process.env.LAB_AFTER_MS } : {}),
    ...(process.env.LAB_TOP ? { LAB_TOP: process.env.LAB_TOP } : {}),
    ...(rest.includes("--profile") ? { LAB_PROFILE: "1" } : {}),
    ...(rest.includes("--reads") ? { LAB_READS: "1" } : {}),
  };
  const t0 = performance.now();
  const p = Bun.spawn([process.execPath, import.meta.path, "child"], { env, cwd: home, stdout: "inherit", stderr: "inherit" });
  let over = false;
  void p.exited.then(() => (over = true));
  let listening = 0;
  while (!over) {
    // An app's own first words: hello, then what it draws.
    if (!listening && (await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(60_000) }).then((r) => r.ok, () => false))) listening = performance.now() - t0;
    if (listening) {
      const c = await connect(port, { timeoutMs: 60_000 });
      if (c) {
        console.log(`FIRST health ${Math.round(listening)} ms, an app's first screen ${Math.round(performance.now() - t0)} ms (${c.replayed.length} events, head ${c.headSeq})`);
        c.close();
        break;
      }
    }
    await Bun.sleep(25);
  }
  process.exit(await p.exited);
}
