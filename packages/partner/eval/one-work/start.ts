// D1250: how work starts and goes on from one ordinary sentence, on real cheap agents: a made-up little
// program, real core, runner and partner (ducter.ts). Prints what was said, opened, named, reported and made.
//
//   bun packages/partner/eval/one-work/start.ts --job rewrite|typo|two|flag|eight|many|plan|day [--minutes 12] [--in <folder>] [--out <file.json>]
//
// `day`: a short sentence, a change of mind while it is at work, "stop here" and "go on". Each run leaves its own
// folder (under --in, or the temporary one) for a look. DUCTER_PIECES and DUCTER_PIECES_CHECK are taken as set.
import "./env.ts";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ducter } from "./ducter.ts";
import { emptyTrace } from "./trace.ts";

const arg = (name: string, or: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? or : (process.argv[i + 1] ?? or);
};

const TALLY = `#!/usr/bin/env python3
"""tally: a little expense book in one JSON file (TALLY_FILE, default ./tally.json)."""
import json, os, sys, csv, datetime
F = os.environ.get("TALLY_FILE", "tally.json")
def load():
    return json.load(open(F)) if os.path.exists(F) else {"items": [], "budget": {}, "next": 1}
def save(d): json.dump(d, open(F, "w"), indent=1)
def money(c): return "%d.%02d" % (c // 100, c % 100)
def cents(s):
    a, _, b = s.partition(".")
    return int(a) * 100 + int((b + "00")[:2])
def main(a):
    d = load(); cmd = a[0] if a else "help"
    if cmd == "add":  # add AMOUNT CATEGORY NOTE... [--on YYYY-MM-DD]
        on = datetime.date.today().isoformat()
        if "--on" in a: i = a.index("--on"); on = a[i + 1]; del a[i:i + 2]
        it = {"id": d["next"], "c": cents(a[1]), "cat": a[2].lower(), "note": " ".join(a[3:]), "on": on}
        d["items"].append(it); d["next"] += 1; save(d); print("#%d %s %s" % (it["id"], money(it["c"]), it["cat"]))
        spent = sum(x["c"] for x in d["items"] if x["cat"] == it["cat"] and x["on"][:7] == on[:7])
        if it["cat"] in d["budget"] and spent > d["budget"][it["cat"]]: print("over budget: %s by %s" % (it["cat"], money(spent - d["budget"][it["cat"]])))
    elif cmd == "list":  # list [CATEGORY]
        for x in sorted(d["items"], key=lambda x: (x["on"], x["id"])):
            if len(a) < 2 or x["cat"] == a[1].lower(): print("#%-3d %s %9s %-10s %s" % (x["id"], x["on"], money(x["c"]), x["cat"], x["note"]))
    elif cmd == "edit":  # edit ID FIELD VALUE
        for x in d["items"]:
            if x["id"] == int(a[1]):
                k = {"amount": "c", "category": "cat", "note": "note", "date": "on"}[a[2]]
                x[k] = cents(a[3]) if k == "c" else " ".join(a[3:])
                save(d); print("ok"); break
        else: print("no such item"); return 1
    elif cmd == "drop":  # drop ID
        n = len(d["items"]); d["items"] = [x for x in d["items"] if x["id"] != int(a[1])]; save(d)
        print("ok" if len(d["items"]) < n else "no such item"); return 0 if len(d["items"]) < n else 1
    elif cmd == "month":  # month YYYY-MM
        t = {}
        for x in d["items"]:
            if x["on"].startswith(a[1]): t[x["cat"]] = t.get(x["cat"], 0) + x["c"]
        for k in sorted(t, key=lambda k: (-t[k], k)): print("%-10s %9s" % (k, money(t[k])))
        print("%-10s %9s" % ("total", money(sum(t.values()))))
    elif cmd == "budget":  # budget CATEGORY AMOUNT
        d["budget"][a[1].lower()] = cents(a[2]); save(d); print("ok")
    elif cmd == "export":  # export FILE
        w = csv.writer(open(a[1], "w", newline="")); w.writerow(["id", "date", "amount", "category", "note"])
        for x in d["items"]: w.writerow([x["id"], x["on"], money(x["c"]), x["cat"], x["note"]])
        print("%d rows" % len(d["items"]))
    elif cmd == "import":  # import FILE (by its headings; a row already there is skipped)
        n = 0; have = {(x["on"], x["c"], x["cat"], x["note"]) for x in d["items"]}
        for r in csv.DictReader(open(a[1])):
            k = (r["date"], cents(r["amount"]), r["category"].lower(), r["note"])
            if k in have: continue
            have.add(k); d["items"].append({"id": d["next"], "on": k[0], "c": k[1], "cat": k[2], "note": k[3]}); d["next"] += 1; n += 1
        save(d); print("%d added" % n)
    else: print("tally add|list|edit|drop|month|budget|export|import")
    return 0
if __name__ == "__main__": sys.exit(main(sys.argv[1:]) or 0)
`;

const PLAN = `# Tally for the whole family

1. Store: SQLite through bun, moved over from tally.json without losing a row; a second run changes nothing.
2. People: each has a name and a colour; every expense belongs to one; old rows go to "home".
3. Adding, editing and deleting, each undoable once within a minute.
4. Month page: totals by category and by person, with last month beside it.
5. Budgets by category and by person, a warning at 80 % and when over.
6. Standing bills (rent on the 1st, water every second month), written by themselves once, also after days switched off.
7. Receipts: a photo with an expense, shown small, opened large, gone when the expense goes.
8. Search by words, amount range, person and month, all at once.
9. CSV out and in; a file that went out comes back in without doubles; a broken row is named, the rest goes in.
10. Works on a phone at 360 wide, light and dark.
11. A four-digit code for the house; five wrong ones wait a minute.
12. A backup each night, the last seven kept, and a way to put one back.

Each has its own tests and its own part in docs/guide.md. No packages.
`;

type Step = { say: string; /** Said while it is at work, this long after. */ after?: number; /** Said when all is at rest. */ rest?: true };
const JOBS: Record<string, Step[]> = {
  rewrite: [{ say: "把 {repo} 里的 tally 用 TypeScript 重写，用 bun 跑，别用第三方库" }],
  typo: [{ say: "{repo} 的 README 里 expences 拼错了，改一下" }],
  two: [{ say: "{repo} 里 `tally list` 碰到空的账本什么都不说，改成说一句还没有记账，README 里也补上 list 怎么用" }],
  flag: [{ say: "in {repo}, let `tally list` take --since YYYY-MM-DD, and add a test for it" }],
  eight: [{ say: "in {repo}, start a new tally in TypeScript for bun, no packages: adding, listing, editing and deleting expenses, month totals, budgets that warn, csv export and csv import" }],
  many: [{ say: "{repo} 里的 tally 太简陋了，给家里人用不了。做成一个网页版：记账、改、删、按月看、预算提醒、几个人各记各的再合起来看、定期的账（房租水电）自动记、拍的小票能附上、搜索、导入导出，手机上也要好用。用 bun，别装别的包" }],
  plan: [{ say: "{repo} 里我写了个 PLAN.md，你就照着做吧" }],
  day: [
    { say: "把 {repo} 里的 tally 用 TypeScript 重写，用 bun 跑，别用第三方库" },
    { say: "对了，金额前面都加上 ¥，导出的 csv 里不要加", after: 45_000 },
    { say: "这个先停一下", after: 45_000 },
    { say: "接着弄吧", rest: true },
    { say: "弄到哪了", after: 30_000 },
  ],
};

const steps = JOBS[arg("job", "")];
if (!steps) throw new Error(`--job ${Object.keys(JOBS).join("|")}`);
const dir = realpathSync(mkdtempSync(join(arg("in", tmpdir()), "ducter-start-")));
const repo = join(dir, "tally");
mkdirSync(repo);
writeFileSync(join(repo, "tally.py"), TALLY);
writeFileSync(join(repo, "README.md"), "# tally\n\nKeeps your expences in one JSON file.\n\n    python3 tally.py add 12.50 food lunch\n");
if (arg("job", "") === "plan") writeFileSync(join(repo, "PLAN.md"), PLAN);
const git = (cwd: string, ...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...a], { cwd, encoding: "utf8" });
git(repo, "init", "-qb", "main");
git(repo, "add", ".");
git(repo, "commit", "-qm", "tally");

const trace = emptyTrace("ducter", arg("model", "haiku"), arg("job", ""));
let t0 = Date.now();
const arm = await ducter({ dir, repo, model: trace.model, sittings: false, kept: {}, trace, now: () => Date.now() - t0 });
t0 = Date.now();
const end = t0 + Number(arg("minutes", "12")) * 60_000;
const until = async (ok: () => boolean) => {
  while (!ok() && Date.now() < end) await Bun.sleep(500);
};
try {
  for (const s of steps) {
    if (s.rest) await until(() => arm.resting());
    if (s.after) {
      await until(() => arm.atWork() || arm.resting());
      await Bun.sleep(s.after);
    }
    trace.said.push({ step: s.say, at: Date.now() - t0, text: s.say.replace("{repo}", repo) });
    await arm.say(s.say.replace("{repo}", repo));
    await Bun.sleep(3_000);
  }
  // At rest for a while: Ducter's own check may still start the next thing.
  let since = 0;
  await until(() => {
    if (!arm.resting()) since = 0;
    else since ||= Date.now();
    return since > 0 && Date.now() - since > 40_000;
  });
  trace.ms = Date.now() - t0;
  const clip = (x: string, n = 700) => x.replaceAll(dir, "~").replace(/\s+/g, " ").slice(0, n);
  const rows: [number, string][] = [
    ...trace.said.map((x): [number, string] => [x.at, `PERSON  ${clip(x.text)}`]),
    ...trace.heard.map((x): [number, string] => [x.at, `${x.by === "maker" ? "TASK" : "DUCTER"}  ${clip(x.text)}`]),
    ...trace.cards.map((x): [number, string] => [x.at, `CARD  ${clip(x.text)}`]),
    ...trace.sent.map((x): [number, string] => [x.at, `   to ${x.maker}: ${clip(x.text, 260)}`]),
    ...trace.tools.map((x): [number, string] => [x.at, `   ${x.maker} ${x.name.replace("mcp__ducter__", "")} ${clip(x.what, /checkpoint|report/.test(x.name) ? 900 : 110)}${x.refused ? ` !! ${clip(x.refused, 160)}` : ""}`]),
  ];
  for (const [at, line] of rows.sort((a, b) => a[0] - b[0])) console.log(`${String(Math.round(at / 1000)).padStart(4)}s ${line}`);
  for (const p of arm.places()) console.log(`-- ${p === repo ? "their folder" : "the task's copy"}\n${git(p, "log", "--oneline", "main..HEAD")}${git(p, "status", "--short")}`);
  const cost = Object.values(trace.used).reduce((s, u) => s + u.input * 0.1 + u.output * 0.5 + u.cacheRead * 0.01 + u.cacheWrite * 0.125, 0) / 1e6;
  console.log(`${Math.round(trace.ms / 1000)} s, ${trace.makers} task session(s), ${trace.compactions} compactions, ≈$${cost.toFixed(3)} at the eval's list price`);
  if (arg("out", "")) writeFileSync(arg("out", ""), JSON.stringify(trace, null, 1));
} finally {
  await arm.stop();
  console.log(`left: ${dir}`);
}
process.exit(0);
