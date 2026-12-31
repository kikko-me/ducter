// D1276's keys where they broke when somebody else read them: each of these failed before it was mended.
import { afterAll, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { A } from "../src/app.ts";
import { AskGate } from "../src/ask-run.ts";
import { strings } from "../src/i18n.ts";
import { Store } from "../src/store.ts";
import { rendered, withChrome, type Tab } from "./chrome-probe.ts";

const X = A as any;
const had = { S: A.S, L: A.L, route: A.route, send: A.send, partners: A.partners, partnerShown: A.partnerShown, conn: X.conn, status: A.status };
let sent: any[] = [];
let at = 0;
const ask = (id: string, more: object = {}) => ({ seq: ++at, ts: new Date().toISOString(), persona: "default", stream: "task:t1", origin: "system", kind: "decision", body: { decisionId: id, taskId: "t1", question: "Keep the old name?", goLabel: "Keep it", defaultOption: "go", reversible: true, ...more } });
const decides = () => sent.filter((f) => f.t === "decide").map((f) => `${f.decisionId}:${f.option}`);
beforeEach(() => {
  sent = [];
  at = 0;
  A.L = strings("en");
  A.S = new Store();
  A.S.apply({ t: "welcome", persona: "default", personaName: "Ducter", headSeq: 0 } as never);
  A.S.welcomed = true;
  A.status = "connected";
  A.send = ((f: any) => (sent.push(f), true)) as never;
});
afterAll(() => {
  for (const id of [...X.heldAnswers.keys()]) clearTimeout(X.heldAnswers.get(id).timer), X.heldAnswers.delete(id);
  Object.assign(A, had);
});

test("an answer against the default goes before the default does", async () => {
  A.S.apply({ t: "events", events: [ask("d1", { defaultAt: new Date(Date.now() + 1500).toISOString() })] } as never);
  A.decideHeld("d1", "hold", () => ({ words: "You said: Not now" }));
  await Bun.sleep(1400);
  expect(decides()).toEqual(["d1:hold"]); // the default, go, applies at 1500
});

test("an answer still in its 6 s goes though the partner shown was switched", () => {
  A.partners = [{ id: "default", name: "Ducter", look: "sand" }, { id: "p_moss", name: "Moss", look: "moss" }] as never;
  A.partnerShown = "default";
  A.S.apply({ t: "events", events: [ask("d1")] } as never);
  const d = A.S.decisions.get("d1")!;
  A.decideHeld("d1", "go", () => ({ words: "You said: Keep it" }));
  A.switchPartner("p_moss");
  A.sendAllHeld(); // its 6 s are over
  expect({ sent: decides(), readsAsAnswered: d.pending }).toEqual({ sent: ["d1:go"], readsAsAnswered: "go" });
});

test("Undo is not offered for an answer that another device already settled", () => {
  A.S.apply({ t: "events", events: [ask("d1")] } as never);
  A.toasts = [];
  A.decideHeld("d1", "go", () => ({ words: "You said: Keep it" }));
  A.receive({ t: "events", events: [{ ...ask("d1"), kind: "decision_resolved", body: { decisionId: "d1", option: "hold", by: "user" } }] } as never);
  expect(A.toasts.filter((x) => x.action).map((x) => x.text)).toEqual([]);
});

test("⌘Enter sends a message; macOS never says its Enter came up; the next question is still offered", () => {
  const g = new AskGate();
  g.press("Enter", false, 0, true); // ⌘Enter in a composer: no keyup is heard while ⌘ is down
  g.arrive("Keep the old name?", true, 5000);
  expect(g.due(10_000)).toBe(true);
});

// ---------- the page itself: the real opened task ----------
const web = join(import.meta.dir, "..");
const src = (f: string) => JSON.stringify(join(web, "src", f));
const PROBE = `
import { h, render } from ${JSON.stringify(join(web, "../../node_modules/preact/dist/preact.module.js"))};
import { A } from ${src("app.ts")};
import { Store } from ${src("store.ts")};
import { strings } from ${src("i18n.ts")};
import { wantAsk } from ${src("ask-run.ts")};
import { watchAskKeys } from ${src("ask-keys.ts")};
import { TaskView } from ${src("views.tsx")};
import { escUp } from ${src("wide.ts")};
import { pauseKey } from ${src("keymap.tsx")};
import { sidebarKey } from ${src("sidebar.tsx")};
const sent = [];
let seq = 0;
const ev = (kind, body, stream = "task:t1") => A.receive({ t: "events", events: [{ seq: ++seq, ts: new Date().toISOString(), persona: "default", stream, origin: "system", kind, body }] });
A.S = new Store(); A.L = strings("en"); A.status = "connected";
A.S.apply({ t: "welcome", persona: "default", personaName: "Ducter", headSeq: 0 }); A.S.welcomed = true;
A.send = (f) => (sent.push(f), true);
A.route = { name: "task", id: "t1", full: true };
watchAskKeys(window);
ev("task_open", { taskId: "t1", title: "Rename the app", brief: "x", harness: "claude-code", place: { kind: "none" } });
ev("decision", { decisionId: "d1", taskId: "t1", question: "Keep the old name?", goLabel: "Keep it", defaultOption: "go", reversible: true });
wantAsk("d1");
const root = document.getElementById("app");
const draw = () => A.route.name === "task" && render(h(TaskView, { id: "t1", full: true }), root);
A.onChange(draw); draw();
A.go = (r) => ((A.route = r), draw());
Object.assign(globalThis, { A, escUp, pauseKey, sidebarKey, sent, ev, ready: () => true, decides: () => sent.filter((f) => f.t === "decide").map((f) => f.decisionId + ":" + f.option), on: () => document.activeElement?.textContent?.replace(/[\\u200b\\u2060]/g, "") ?? "", asked: () => document.querySelector(".decision .q")?.textContent?.replace(/[\\u200b\\u2060]/g, "") });
`;
/** The probe's page, with the keyboard on it. */
async function onPage(fn: (tab: Tab, key: (key: string) => Promise<void>) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), "ask-breaks-"));
  try {
    writeFileSync(join(dir, "probe.ts"), PROBE);
    const b = await Bun.build({ entrypoints: [join(dir, "probe.ts")], target: "browser", format: "esm", tsconfig: join(web, "tsconfig.json"), define: { "process.env.NODE_ENV": '"production"' } });
    if (!b.success) throw new AggregateError(b.logs, "the probe did not build");
    const js = (await b.outputs[0]!.text()).replace(/<\/script/gi, "<\\/script");
    const css = readFileSync(join(web, "static/app.css"), "utf8");
    await withChrome(async (tab) => {
      await tab.send("Emulation.setFocusEmulationEnabled", { enabled: true });
      await tab.send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
      await tab.show(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${css}</style></head><body><div id="app"></div><script type="module">${js}</script></body></html>`, "ready");
      await fn(tab, async (key) => {
        for (const type of ["keyDown", "keyUp"]) await tab.send("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: key === "Enter" ? 13 : 27, ...(type === "keyDown" && key === "Enter" ? { text: "\r" } : {}) });
      });
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
/** Until `js` holds on the page, 5 s at most. */
async function until(tab: Tab, js: string) {
  for (let i = 0; i < 100 && !(await tab.probe<boolean>(js)); i++) await Bun.sleep(50);
  expect({ js, holds: await tab.probe<boolean>(js) }).toEqual({ js, holds: true });
}
const OFFERED = "document.activeElement.matches('button') && /Keep it/.test(on())";

rendered("Enter never answers a question that took the place of the one that was read", async () => {
  await onPage(async (tab, key) => {
    await until(tab, OFFERED);
    // The agent asks something else, one that can't be taken back.
    await tab.probe(`(ev("decision", { decisionId: "d2", taskId: "t1", question: "Delete the live table?", goLabel: "Delete it", defaultOption: "hold", reversible: false }), 0)`);
    await until(tab, "/Delete/.test(asked())");
    await key("Enter");
    expect(await tab.probe<string[]>("decides()")).toEqual([]);
  });
});

rendered("nor new words of the same question", async () => {
  await onPage(async (tab, key) => {
    await until(tab, OFFERED);
    await tab.probe(`(ev("decision", { decisionId: "d1", taskId: "t1", question: "Delete the live table?", goLabel: "Keep it", defaultOption: "go", reversible: true }), 0)`);
    await until(tab, "/Delete/.test(asked())");
    await key("Enter");
    expect(await tab.probe<string>("A.S.decisions.get('d1').pending ?? ''")).toBe("");
  });
});

rendered("a new name typed under the task's head is kept by Enter", async () => {
  await onPage(async (tab, key) => {
    await tab.probe(`(A.naming = { id: "t1", draft: "Rename the app" }, A.changed(), 0)`);
    await until(tab, "!!document.querySelector('.task-naming input')");
    await Bun.sleep(300);
    await tab.probe("document.querySelector('.task-naming input').select()");
    await tab.send("Input.insertText", { text: "Another name" });
    await key("Enter");
    expect(await tab.probe<unknown[]>("sent.filter((f) => f.t === 'past_mark').map((f) => f.patch.name)")).toEqual(["Another name"]);
  });
});

rendered("Esc with the times of Ask me later open closes them, and stays on the task", async () => {
  await onPage(async (tab, key) => {
    await tab.probe(`(A.laterOpen.add("d1"), A.changed(), addEventListener("keydown", escUp), 0)`);
    await until(tab, "!!document.querySelector('.later')");
    await key("Escape");
    expect(await tab.probe<unknown>("({ on: A.route.name, open: A.laterOpen.has('d1') })")).toEqual({ on: "task", open: false });
  });
});

rendered("under a sheet ⌘J and ⌘. do nothing, and Esc is the sheet's even when the keyboard fell out of it", async () => {
  await onPage(async (tab, key) => {
    await tab.probe(`(globalThis.shut = 0, ev("task_state", { taskId: "t1", attention: "working" }), document.body.insertAdjacentHTML("beforeend", '<div id="sheet" role="dialog" aria-modal="true" style="position:fixed;inset:0">Steps</div>'), document.getElementById("sheet").addEventListener("keydown", (e) => e.key === "Escape" && (e.stopPropagation(), shut++, e.currentTarget.remove())), document.activeElement?.blur?.(), addEventListener("keydown", escUp), addEventListener("keydown", pauseKey), addEventListener("keydown", sidebarKey), 0)`);
    await tab.probe(`(sent.length = 0, dispatchEvent(new KeyboardEvent("keydown", { key: ".", metaKey: true })), dispatchEvent(new KeyboardEvent("keydown", { key: "j", code: "KeyJ", metaKey: true })), 0)`);
    expect(await tab.probe<unknown>("({ sent: sent.map((f) => f.t), on: A.route.id })")).toEqual({ sent: [], on: "t1" });
    await key("Escape");
    expect(await tab.probe<unknown>("({ shut, on: A.route.name })")).toEqual({ shut: 1, on: "task" });
  });
});

rendered("Esc that only puts the input method's candidates away leaves the name being typed", async () => {
  await onPage(async (tab) => {
    await tab.probe(`(A.naming = { id: "t1", draft: "Rename the app" }, A.changed(), 0)`);
    await until(tab, "!!document.querySelector('.task-naming input')");
    await tab.probe(`(document.querySelector(".task-naming input").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, isComposing: true })), 0)`);
    await Bun.sleep(100);
    expect(await tab.probe<boolean>("!!document.querySelector('.task-naming input')")).toBe(true);
  });
});

rendered("the answer Enter gives is ringed, also when a press of the pointer brought the keyboard there", async () => {
  await onPage(async (tab) => {
    await until(tab, OFFERED);
    expect(await tab.probe<string>("getComputedStyle(document.activeElement).outlineStyle")).toBe("solid");
  });
});
