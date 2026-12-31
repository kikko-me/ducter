// D1212: the real backup page and the real "from a backup" pages, under the real app.css and the app's own fonts:
// the passphrase is never cut (at 320 it lost its last four letters under the Copy button), nothing runs past its
// column, a phone's targets are 44 px, and the card with the place stands still from the first look to every night.
// Only a rendered page can show any of these.
import { describe, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { rendered, withChrome } from "./chrome-probe.ts";

const web = join(import.meta.dir, "..");
const css = readFileSync(join(web, "static/app.css"), "utf8").replace(/url\("((?:fonts\/)?[\w-]+\.woff2?)"\)/g, (_, f) => `url("file://${join(web, "static", f)}")`);
const SETTINGS = [
  "off", "off_no_places", "off_stopped", "checking", "checking_asks", "checking_change", "passphrase", "passphrase_here", "passphrase_anew", "passphrase_anew_former", "passphrase_after_shut", "passphrase_fresh_former", "on_former", "on_former_same", "on_aside", "on_former_aside", "on+new", "on+places", "on_former+new", "on_former_same+new", "passphrase_elsewhere", "passphrase_fresh", "passphrase_fresh_off", "passphrase_fresh_elsewhere", "passphrase_unseen", "first_starting", "first", "first_waiting", "on", "on_bucket", "on_here", "on_now", "on_up", "on_unseen", "on_going_up", "on_not_up", "on_not_up_long", "first_here", "first_not_up",
  "flaws_skipped", "flaws_late", "flaws_lost", "flaws_gone", "flaws_note", "flaws_kept", "flaws_kept_bucket", "flaws_kept_drive", "flaws_all", "flaws_again", "flaws_again_one", "flaws_unread", "flaws_left", "flaws_stuck", "flaws_old", "off_left", "shut_left", "first_left", "passphrase_left", "flaws_left_gap", "flaws_left_gaps", "flaws_older", "flaws_older_away", "flaws_ended", "flaws_ready", "flaws_here", "flaws_here_one", "again_asking", "again_none", "passphrase_bucket", "failing_clock_here", "broke_too_many_keys", "flaws_opens", "on_unsure", "failing_key_gone", "failing_key_shut", "flaws_newer", "failing_region", "failing_no_space", "failing_another", "broke_region", "broke_no_space",
  "failing_not_allowed", "failing_long_key_refused", "failing_long_not_there", "failing_clock", "broke_another", "broke_not_allowed", "broke_no_bucket", "broke_key_refused", "broke_change",
  "shut", "look_listing", "look_days", "look_none", "look_opening", "look_opened", "look_failed",
];
const ARRIVE = ["bare", "from", "picked", "bucket", "passphrase", "nothing", "not_allowed", "looking", "looking_asks", "found", "found_damaged", "found_less", "found_older", "received_older", "arrived_older", "arrived_late", "found_gap", "found_gap_whole", "found_gap_all", "received_gap", "received_gap_several", "arrived_aside", "arrived_gap", "found_unread", "found_more", "found_more_damaged", "stuck_less", "arrived_less", "found_no_space", "received_less", "receiving"];
type Got = { bad: string[]; y: Record<"title" | "card" | "row" | "acts" | "bar", number | null>; fonts: number; w: number };

describe("D1212 backups, drawn", () => {
  rendered("everything fits, and the frame stands still", async () => {
    const built = await Bun.build({ entrypoints: [join(import.meta.dir, "backup-probe.tsx")], target: "browser", format: "esm", tsconfig: join(web, "tsconfig.json"), define: { "process.env.NODE_ENV": '"production"' } });
    if (!built.success) throw new AggregateError(built.logs, "the probe didn't build");
    const js = (await built.outputs[0]!.text()).replace(/<\/script/gi, "<\\/script");
    const bad: string[] = [];
    await withChrome(async (tab) => {
      for (const l of ["zh", "en"]) {
        await Bun.write(join(tab.dir, `${l}.html`), `<!doctype html><html lang="${l === "zh" ? "zh-CN" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}
html,body{height:auto!important;overflow:visible!important;position:static!important}</style></head><body style="margin:0;padding:24px 0"><div id="app"></div><script type="module">${js}</script></body></html>`);
        await tab.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
        await tab.open(`file://${join(tab.dir, `${l}.html`)}#${l}`, "measure");
        // Chinese is the shorter of the two: where it fits at 320, it fits wider.
        for (const w of l === "zh" ? [320, 1000] : [320, 390, 1000]) {
          await tab.send("Emulation.setDeviceMetricsOverride", { width: w, height: 844, deviceScaleFactor: 1, mobile: w < 800 });
          await tab.send("Emulation.setTouchEmulationEnabled", { enabled: w < 800 });
          const at: Record<string, Got> = {};
          for (const [where, scenes] of [["settings", SETTINGS], ["arrive", ARRIVE]] as const)
            for (const s of scenes) {
              const g: Got = await tab.probe(`show(${JSON.stringify(where)}, ${JSON.stringify(s)}).then(measure)`, { awaitPromise: true });
              at[`${where} ${s}`] = g;
              for (const b of new Set(g.bad)) bad.push(`${w} ${l} ${where} ${s}: ${b}`);
            }
          const of = (k: keyof Got["y"], ...scenes: string[]) => ({ w, l, k, at: [...new Set(scenes.map((s) => at[s]!.y[k]))].length });
          const S = (...x: string[]) => x.map((s) => `settings ${s}`);
          // From making the first one to every night: the place, what is under it, and what can be done, all in one spot.
          for (const k of ["title", "card", "row", "acts"] as const) expect(of(k, ...S("first_starting", "first", "on", "on_now"))).toEqual({ w, l, k, at: 1 });
          expect(of("title", ...S("off", "checking", "passphrase", "on"))).toEqual({ w, l, k: "title", at: 1 });
          expect(of("bar", "arrive looking", "arrive receiving")).toEqual({ w, l, k: "bar", at: 1 });
          // A computer with no drive and no disk has the way in all the same (a real walk on a fresh home lost it).
          await tab.probe(`show("arrive", "bare").then(measure)`, { awaitPromise: true });
          expect(await tab.probe(`document.querySelectorAll(".mv-acts button").length`)).toBe(1);
          // What the button means for good is a line of its own on a phone, not a column beside it.
          if (w < 800)
            for (const s of ["passphrase_anew", "off_no_places"]) {
              await tab.probe(`show("settings", ${JSON.stringify(s)}).then(measure)`, { awaitPromise: true });
              const beside = await tab.probe(`[...document.querySelectorAll(".mv-next small")].filter((x) => x.getBoundingClientRect().width < x.parentElement.clientWidth - 1).length`);
              expect({ w, l, s, beside }).toEqual({ w, l, s, beside: 0 });
            }
          // One whose entries went bad says so before it is chosen; the latest without a gap is one press away, and so is the way back.
          await tab.probe(`show("arrive", "found_gap").then(measure)`, { awaitPromise: true });
          const card = () => tab.probe(`({ day: document.querySelector(".mv-copies b").textContent, lacks: document.querySelectorAll(".mv-copies .lacks").length })`);
          const press = () => tab.probe(`(document.querySelector(".mv-gap button").click(), new Promise((ok) => setTimeout(ok, 60)))`, { awaitPromise: true });
          const newest = await card();
          expect(newest.lacks).toBe(1);
          await press();
          const whole = await card();
          expect([whole.lacks, whole.day === newest.day]).toEqual([0, false]);
          await press();
          expect(await card()).toEqual(newest);
          // Whose they are comes first; another one's days are its own, and its latest is chosen.
          await tab.probe(`show("arrive", "found_more").then(measure)`, { awaitPromise: true });
          const whose = () => tab.probe(`({ whose: [...document.querySelectorAll(".mv-whose .select-row")].map((x) => x.classList.contains("on")), day: document.querySelector(".mv-copies b").textContent })`);
          const one = await whose();
          expect(one.whose).toEqual([true, false, false]);
          await tab.probe(`(document.querySelectorAll(".mv-whose .select-row")[1].click(), new Promise((ok) => setTimeout(ok, 60)))`, { awaitPromise: true });
          const two = await whose();
          expect(two.whose).toEqual([false, true, false]);
          expect(two.day).not.toBe(one.day);
          // A passphrase of its own is there to choose when a place is changed, off; never the first time.
          await tab.probe(`show("settings", "off").then(measure)`, { awaitPromise: true });
          expect(await tab.probe(`document.querySelectorAll(".bkp-fresh input").length`)).toBe(0);
          await tab.probe(`show("settings", "off_stopped").then(measure)`, { awaitPromise: true });
          expect(await tab.probe(`[...document.querySelectorAll(".bkp-fresh input")].map((x) => x.checked)`)).toEqual([false]);
          // One that turned out damaged can't be chosen again, and says so; the one before it is ready.
          await tab.probe(`show("arrive", "found_damaged").then(measure)`, { awaitPromise: true });
          expect(await tab.probe(`(() => { const r = [...document.querySelectorAll(".mv-copies .select-row")]; return { off: r.map((x) => x.disabled).indexOf(true), n: r.filter((x) => x.disabled).length, on: r.findIndex((x) => x.classList.contains("on")), said: !!r[0].querySelector(".bad").textContent }; })()`)).toEqual({ off: 0, n: 1, on: 1, said: true });
          expect(at["settings passphrase"]!.w).toBe(w);
          expect(at["settings passphrase"]!.fonts).toBeGreaterThan(0);
        }
      }
    });
    expect(bad).toEqual([]);
  });
});
