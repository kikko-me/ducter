// D1292 (2): when a question is said short, and where one that is gone to stands.
import { expect, test } from "bun:test";
import { foldsAsk, goOffered, headFor, mostFor, seatOf } from "../src/ask-fold.tsx";
import { lastQuestion, onlyAgrees } from "@ducter/protocol/src/ask-text.ts";
import { askMark } from "../src/ask-guard.ts";
import { TABLES } from "../src/i18n.ts";

test("a question that fits is drawn as it always was; one that takes over is said short", () => {
  const at = { most: mostFor(844), lines: 4, extras: false };
  expect(foldsAsk({ ...at, height: 187 })).toBe(false); // a short one
  expect(foldsAsk({ ...at, height: 320 })).toBe(false); // four lines: nothing would be won by three
  expect(foldsAsk({ ...at, height: 431, lines: 8 })).toBe(true);
  expect(foldsAsk({ ...at, height: 555, lines: 1, extras: true })).toBe(true); // its words are short, what goes out isn't
  expect(foldsAsk({ ...at, height: 200, lines: 1, extras: true })).toBe(false);
  // The same card on a big screen is whole.
  expect(foldsAsk({ most: mostFor(1300), lines: 8, extras: false, height: 431 })).toBe(false);
  expect([568, 640, 844].map((h) => headFor(mostFor(h)))).toEqual([1, 2, 2]);
  // A holder of its own says how much: a tray of 240.
  expect(foldsAsk({ ...at, height: 260, lines: 8, most: 240 })).toBe(true);
});

test("gone to, it stands low with what was said before it above; a tall one leaves a fifth", () => {
  expect(seatOf(700, 290)).toBe(700 - 290 - 16);
  expect(seatOf(400, 390)).toBe(80);
});

test("opened whole it is another card to the answer guard, so a finger can't land on a Go that moved", () => {
  const d = { decisionId: "d", goLabel: "Publish" };
  expect(askMark(d, true)).not.toEqual(askMark(d, false));
  expect(askMark(d, false)).toEqual(askMark(d));
});

test("every kind the row can name is there in both languages", () => {
  for (const l of [TABLES.zh, TABLES.en]) for (const k of ["web", "account", "forwarded", "shared", "chat", "agent"]) expect(l[`ask.rest.from.${k}`]).toBeTruthy();
});

test("what a press does is never cut nor left out: folded, opened or never folded, the card says all its Go does, or there is no Go", () => {
  const long = "Send the 214 letters first, then publish tonight at 11 and lead every old link to the new page";
  for (const action of ["Publish", long, "", "Go"]) for (const label of ["Go", "Hand it to Codex"]) for (const l of [true, false]) for (const shut of [true, false]) for (const cut of [undefined, "short", "ends"] as const) for (const reversible of [true, false]) for (const short of [true, false]) {
    const does = label === "Go" ? (action === "Go" ? "" : action) : label;
    const r = goOffered({ action, label, plain: "Go", long: l, shut, short, reversible, ...(cut && short ? { cut } : {}) });
    if (!short) expect(r.go).toBe(true); // opened, it is always offered
    if (!r.go) continue;
    if (does) expect(r.label === does || r.does === does).toBe(true);
    else expect(!short || cut === undefined || (cut === "short" && reversible)).toBe(true); // all its words are there, or the ones that ask
  }
  const read = (f: string) => require("node:fs").readFileSync(new URL(`../${f}`, import.meta.url), "utf8") as string;
  // The button never cuts it and the line never does.
  expect(/\.dk > \.dk-does \{[^}]*\}/.exec(read("static/app.css"))![0]).not.toMatch(/clamp|ellipsis|overflow: hidden|nowrap/);
  // One place offers a Go, for every card on every surface: it is pressed there, and it never goes by the fold first.
  const views = read("src/views.tsx");
  expect(views.match(/giveAnswer\(d, "go"\)/g)).toHaveLength(1);
  expect(views.match(/useGoOffered\(/g)).toHaveLength(2); // itself, and DecideRow
  expect(/function useGoOffered[\s\S]*?\n\}/.exec(views)![0]).not.toMatch(/!fold\?\.fold/);
});

test("the sentence that asks is shown and never earns a Go: only the line the home read does, for what can be undone", () => {
  const q = "The page is done. Publish now, or tonight at 11? There are letters to send first.";
  expect(lastQuestion(q)).toBe("Publish now, or tonight at 11?");
  const at = { action: "", label: "Go", plain: "Go", long: false, shut: false, short: true, reversible: true };
  expect(goOffered({ ...at, cut: "ends" }).go).toBe(false);
  expect(goOffered({ ...at, cut: "short" }).go).toBe(true);
  // What is found by code is found where the words are drawn, after the cut was named "ends": nothing else may call it "short".
  const src = require("node:fs").readFileSync(new URL("../src/ask-fold.tsx", import.meta.url), "utf8") as string;
  expect(src).toContain('said ? "short" : "ends"');
  expect(src.match(/lastQuestion\(/g)).toHaveLength(1);
});

test("a label that only agrees names nothing", () => {
  for (const l of ["Go", "好", "OK.", "好的！", "Yes", "go ahead", "", undefined]) expect(onlyAgrees(l)).toBe(true);
  for (const l of ["Publish", "上线", "Go live", "好，上线", "Continue the release"]) expect(onlyAgrees(l)).toBe(false);
});
