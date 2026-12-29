// D990: the bar a made app clears before the partner calls it ready (design/apps.md, "The bar").
// Code checks what code can check for certain, and says it back to the partner as `fix` in the same
// call (as D439 does for documents); the model judges the rest.
//
// - Its scripts parse: each inline classic script is compiled (new Function), never run.
// - Where this computer has a Chrome (Ducter's own, DUCTER_CHROME, or the system's), the page is
//   opened headless as a client opens it (the same appDocument, its policy, its data), at 390 and
//   1400 wide: it throws nothing as it opens, nothing runs past a 390 phone's edge, the page isn't
//   blank, and what it was filled with shows. A fresh profile each time; the page's own policy keeps
//   it off the network; the run is bounded and never blocks the make (a timeout finds nothing).
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { appDocument } from "@ducter/protocol";
import { findChrome } from "./browser/chrome.ts";
import { chromeRun } from "./browser/run.ts";
import { containerYes } from "./browser/container-yes.ts";
import { inImage } from "@ducter/protocol/src/image.ts";

/** What the check found, in words for the partner (each says what to do instead). */
export type AppCheckFinding = string;

/** Each inline classic script compiled, never run: a syntax error is said with its message. */
export function appScriptIssues(html: string): AppCheckFinding[] {
  const out: AppCheckFinding[] = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let m: RegExpExecArray | null;
  let n = 0;
  while ((m = re.exec(html))) {
    n++;
    const attrs = m[1] ?? "";
    if (/\bsrc\s*=/i.test(attrs) || /\btype\s*=\s*["']?(module|application\/json|text\/template|importmap)/i.test(attrs)) continue;
    try {
      // Compiling builds a function and never calls it.
      new Function(m[2] ?? "");
    } catch (e) {
      if (e instanceof SyntaxError) out.push(`its script ${n > 1 ? `#${n} ` : ""}doesn't parse (${e.message.slice(0, 160)}), so nothing in it runs: fix the code`);
    }
  }
  return out;
}

/** The strings a person would see from its data: names and words, not ids, dates, keys or numbers. */
export function appDataWords(v: unknown, acc: string[] = [], key = ""): string[] {
  if (acc.length >= 24) return acc;
  if (typeof v === "string") {
    const s = v.trim();
    if ([...s].length >= 2 && [...s].length <= 80 && !/^(id|key|from|kind|type|cat|category|color|colour|icon|currency|unit|lang)$/i.test(key) && !/^\d{4}-\d\d-\d\d/.test(s) && !/^[a-z0-9_.:/#-]+$/.test(s) && !/[_/]|^#|:\/\//.test(s)) acc.push(s);
  } else if (Array.isArray(v)) for (const x of v) appDataWords(x, acc, key);
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) appDataWords(x, acc, k);
  return acc;
}

const CANDIDATES = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge", `${homedir()}/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`];

/** A Chrome to look with: Ducter's own or DUCTER_CHROME first, else the system's. Off with DUCTER_APP_CHECK=0. */
export function appCheckChrome(dataDir: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  // Off by switch, and in the test runner unless a test asks for it (a Chrome per made app is slow there).
  if (env.DUCTER_APP_CHECK === "0" || (env.NODE_ENV === "test" && env.DUCTER_APP_CHECK !== "1")) return undefined;
  // In Ducter's container no Chrome runs before the person has turned 上网 on (browser/run.ts).
  if (inImage() && !containerYes(dataDir)) return undefined;
  return findChrome(dataDir, { env })?.path ?? CANDIDATES.find((p) => existsSync(p));
}

// Runs in the page after the app: waits for it to settle, then writes what it found into a <pre>
// that --dump-dom prints. Errors are caught from the first script on (PRE goes before the bridge).
const PRE = `<script>window.__ck={errs:[],sum:null};addEventListener("message",function(e){if(e.data&&e.data.t==="summary")__ck.sum=String(e.data.text||"")});addEventListener("error",function(e){__ck.errs.push(String(e.message||e))});addEventListener("unhandledrejection",function(e){__ck.errs.push("unhandled: "+String(e.reason&&e.reason.message||e.reason))});</script>`;
const DRIVER = (words: string[]) => `<script>setTimeout(function(){try{var vw=document.documentElement.clientWidth,over=[];
var all=document.querySelectorAll("body *");for(var i=0;i<all.length&&over.length<4;i++){var el=all[i];if(el.id==="__ck")continue;var r=el.getBoundingClientRect();if(!r.width||!r.height)continue;var cs=getComputedStyle(el);if(cs.position==="fixed"||cs.visibility==="hidden")continue;
if(r.right>vw+1){var p=el.parentElement,inside=false;while(p&&p!==document.body){var o=getComputedStyle(p).overflowX;if(o==="auto"||o==="scroll"||o==="hidden"){inside=true;break;}p=p.parentElement;}if(!inside)over.push((el.className&&typeof el.className==="string"?"."+el.className.trim().split(/\\s+/).join("."):el.tagName.toLowerCase())+" ("+Math.round(r.right-vw)+"px)");}}
var mash=[];for(var j=0;j<all.length&&mash.length<3;j++){var ks=all[j].children;for(var k=1;k<ks.length;k++){var x=ks[k-1],y=ks[k];var dx=getComputedStyle(x).display,dy=getComputedStyle(y).display;if(dx.indexOf("inline")<0||dy.indexOf("inline")<0)continue;var tx=(x.textContent||"").trim(),ty=(y.textContent||"").trim();if(!/\\d/.test(tx)||!/\\d/.test(ty))continue;var rx=x.getBoundingClientRect(),ry=y.getBoundingClientRect();if(Math.abs(rx.top-ry.top)<4&&ry.left-rx.right<2&&ry.left>=rx.left){mash.push(tx+"|"+ty);break;}}}
var text=(document.body.innerText||"").replace(/\\s+/g," ");var W=${JSON.stringify(words)};var missing=W.filter(function(w){return text.indexOf(w.replace(/\\s+/g," "))<0});
var pre=document.createElement("pre");pre.id="__ck";pre.textContent=JSON.stringify({errs:__ck.errs.slice(0,3),wide:document.documentElement.scrollWidth>vw+1,over:over,blank:text.trim().length===0,missing:missing.slice(0,4),shown:W.length-missing.length,of:W.length,mash:mash,sum:__ck.sum,empty:document.documentElement.hasAttribute("data-empty")});document.body.appendChild(pre);}catch(e){var q=document.createElement("pre");q.id="__ck";q.textContent=JSON.stringify({fail:String(e)});document.body.appendChild(q);}},900);</script>`;

interface Seen {
  errs: string[];
  wide: boolean;
  over: string[];
  blank: boolean;
  missing: string[];
  shown: number;
  of: number;
  /** Two facts drawn touching, each with a number ("2 次" right against "上次 09:05"). */
  mash?: string[];
  /** What it said for its shelf line (ducter.summary), if it did. */
  sum: string | null;
  /** The bridge's first state: it keeps nothing of the person's yet. */
  empty: boolean;
}

async function look(chrome: string, doc: string, width: number, ms: number): Promise<Seen | undefined> {
  const dir = mkdtempSync(join(tmpdir(), "ducter-app-check-"));
  try {
    const file = join(dir, "index.html");
    writeFileSync(file, doc);
    const args = ["--headless=new", "--use-mock-keychain", "--disable-gpu", "--disable-extensions", "--disable-crash-reporter", "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--mute-audio", `--user-data-dir=${join(dir, "profile")}`, `--window-size=${width},900`, "--virtual-time-budget=4000", "--dump-dom", `file://${file}`];
    const run = chromeRun(chrome, args, { root: process.platform === "linux" && process.getuid?.() === 0, write: [dir] });
    const p = Bun.spawn(run.argv, { ...(run.env ? { env: run.env } : {}), stdout: "pipe", stderr: "ignore", stdin: "ignore" });
    const timer = setTimeout(() => p.kill(), ms);
    const out = await new Response(p.stdout).text();
    await p.exited;
    clearTimeout(timer);
    const m = /<pre id="__ck">([\s\S]*?)<\/pre>/.exec(out);
    if (!m?.[1]) return undefined;
    const j = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")) as Seen & { fail?: string };
    return j.fail ? undefined : j;
  } catch {
    return undefined;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * The whole check: the parse first (always), then the page itself where a Chrome is here. Never
 * throws; a check that couldn't run finds nothing (the person's own open still reports an error, D422).
 */
export async function appCheck(a: { id: string; name: string; html: string; data: Record<string, unknown> }, o: { chrome?: string; lang?: string; ms?: number }): Promise<AppCheckFinding[]> {
  const parsed = appScriptIssues(a.html);
  if (parsed.length || !o.chrome) return parsed;
  const words = appDataWords(a.data).slice(0, 12);
  const doc = (dark: boolean) =>
    appDocument(a, { transport: "message", dark, lang: o.lang ?? "en" })
      .replace("<head>", `<head>${PRE}`)
      .replace(/<\/body><\/html>$/, `${DRIVER(words)}</body></html>`);
  const ms = o.ms ?? 12_000;
  const [phone, wide] = await Promise.all([look(o.chrome, doc(false), 390, ms), look(o.chrome, doc(true), 1400, ms)]);
  const out: AppCheckFinding[] = [];
  const errs = [...new Set([...(phone?.errs ?? []), ...(wide?.errs ?? [])])];
  if (errs.length) out.push(`throws as it opens (${errs.slice(0, 2).join("; ").slice(0, 240)}): fix the code so it opens cleanly, with its data and with none`);
  if (phone?.wide || phone?.over.length) out.push(`is wider than a 390px phone${phone.over.length ? ` (${phone.over.slice(0, 3).join(", ")} past the edge)` : ""}: let text wrap, grids use minmax(0,1fr), nothing fixed wider than the screen; a week of days is the kit's k-days`);
  if (phone?.blank) out.push("shows nothing when it opens: draw the k-sum and its items at once, not only after a tap");
  const seen = phone ?? wide;
  if (seen && seen.of >= 2 && seen.shown * 2 < seen.of) out.push(`doesn't show what it was filled with (${seen.missing.slice(0, 3).map((w) => `"${w.slice(0, 30)}"`).join(", ")} are in its data, not on the page): read them with ducter.get and draw them`);
  const mash = [...(phone?.mash ?? []), ...(wide?.mash ?? [])];
  if (mash.length) out.push(`draws two facts touching ("${mash[0]!.replace("|", "")}" reads as one): put each fact in its own span inside a .k-facts, which keeps the gap between them`);
  const sum = (phone ?? wide)?.sum;
  if (sum && /[\u00b7\u2022]|\s\|\s/.test(sum)) out.push(`its shelf line joins facts with a dot ("${sum.slice(0, 60)}"): say it as one short line in words ("2 笔，合计 ¥1,698", "3 waiting, 1 landed")`);
  if (sum && (phone ?? wide)?.empty && /(^|[^\d.,])0([.,]0+)?(?![\d.,])/.test(sum)) out.push(`its shelf line says 0 while it keeps nothing ("${sum.slice(0, 60)}"): say what it will show instead (还没记 / Nothing yet)`);
  return out;
}
