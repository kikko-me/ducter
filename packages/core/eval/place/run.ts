// D1266: which folder a new task's words are about, asked of a real cheap model on made-up words and folders.
//   bun packages/core/eval/place/run.ts [runs=3] [model=haiku] [file.json]
// Uses the signed-in `claude` with no settings, no tools, no session kept. A wrong folder is the fault this
// read exists for; "none" where one was named only costs the person a tap. file.json: [{want, or, words, folders}].
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lastJson } from "../../src/decide.ts";
import { PLACE_SYSTEM, placeQuestion, type PlaceFolder } from "../../src/place-read.ts";
import { CASES, DEV, LIFE } from "./cases.ts";

const runs = Number(process.argv[2] ?? 3);
const model = process.argv[3] ?? "haiku";
const asPlaces = (l: { name: string; path: string }[]): PlaceFolder[] => l.map((f) => ({ ...f, place: { kind: "folder", device: "local", path: f.path } }));
const cases: { want: string; or?: string; words: string; folders: PlaceFolder[] }[] = process.argv[4]
  ? JSON.parse(readFileSync(process.argv[4], "utf8")).map((c: never) => ({ ...(c as object), folders: asPlaces((c as { folders: [] }).folders) }))
  : CASES.map((c) => ({ ...c, folders: asPlaces(c.who === "dev" ? DEV : LIFE) }));
const cwd = mkdtempSync(join(tmpdir(), "ducter-place-eval-"));
const got = cases.map(() => [] as string[]);
const took: number[] = [];
const jobs = cases.flatMap((_, i) => Array.from({ length: runs }, () => i));
let at = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (at < jobs.length) {
    const i = jobs[at++]!;
    const q = placeQuestion(cases[i]!.words, cases[i]!.folders);
    const t = performance.now();
    const p = Bun.spawn(["claude", "-p", "--model", model, "--no-session-persistence", "--setting-sources", "", "--strict-mcp-config", "--tools", "", "--system-prompt", PLACE_SYSTEM], { cwd, stdin: new Blob([q.state]), stdout: "pipe", stderr: "ignore" });
    const j = lastJson(await new Response(p.stdout).text());
    took.push(performance.now() - t);
    const pick = j ? q.pickOf!(j) : undefined;
    got[i]!.push(pick === undefined ? "unread" : pick === "none" ? "none" : (cases[i]!.folders[Number(pick.slice(1)) - 1]?.name ?? "off the list"));
  }
}));
let wrong = 0, missed = 0, unread = 0;
cases.forEach((c, i) => {
  const ok = [c.want, ...(c.or?.split("|") ?? [])];
  const w = got[i]!.filter((x) => x !== "none" && x !== "unread" && !ok.includes(x)).length;
  const m = c.want === "none" ? 0 : got[i]!.filter((x) => x === "none").length;
  unread += got[i]!.filter((x) => x === "unread").length;
  (wrong += w), (missed += m);
  if (w || m) console.log(`${w ? "WRONG " : "no folder"} want ${c.want}: ${got[i]!.join(", ")}  (${c.words.slice(0, 80)})`);
});
took.sort((a, b) => a - b);
if (cases.length === 1) console.log(got[0]!.join(", "));
console.log(`${cases.length} openings × ${runs}: wrong folder ${wrong}, none where one was named ${missed}, unread ${unread}; half within ${Math.round(took[took.length >> 1]!)} ms`);
