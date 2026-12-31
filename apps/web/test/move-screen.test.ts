// D1211: every state and every reason of the contract has its screen, with words in both languages.
import { describe, expect, test } from "bun:test";
import type { MoveBroke, MoveView } from "@ducter/protocol/src/arrive.ts";
import { arriveWords } from "../src/i18n-arrive.ts";
import { addressTyped, bodyOf, codeTyped, HAND_MS, loopback, phoneAddress, screenOf } from "../src/move-screen.ts";

const copies = [{ name: "a.ducter", bytes: 1, at: "2026-01-01T00:00:00Z" }];
const NEW = (arriving: object, why?: MoveBroke) => ({ arriving, ...(why ? { broke: { why } } : {}) }) as MoveView;
const OLD = (leaving: object, why?: MoveBroke) => ({ leaving, ...(why ? { broke: { why } } : {}) }) as MoveView;
const wait = { at: "waiting", address: "http://192.168.1.20:7777", code: "K", until: "" };
const got = { at: "received", from: "Old", asOf: "", entries: 1 };
const gone = { at: "gone", taken: true, since: "", address: "http://192.168.1.20:7777" };
const place = { kind: "drive", app: "google_drive", name: "Google Drive", account: "ada@example.com", at: "/Users/ada/Google Drive" } as const;
const places = [{ id: "a", kind: "drive", app: "google_drive", name: "Google Drive", account: "ada@example.com" }] as const;
const ALL: MoveBroke[] = ["not_there", "key_refused", "no_access", "read_only", "no_bucket", "full", "clock", "not_allowed", "newer", "nothing", "bad_place", "wrong_code", "unreachable", "broke_off", "damaged", "no_space", "older", "expired", "passphrase", "not_home_network", "other_runs", "tasks_lent", "failed"];

describe("D1211 which screen a view is", () => {
  test("the new computer, state by state", () => {
    expect(screenOf(NEW({ at: "choose", copies: [] }))!.id).toBe("choose");
    expect(screenOf(NEW({ at: "choose", copies: [] }), { file: true })!.id).toBe("choose"); // no backup here: no backup page
    expect(screenOf(NEW({ at: "choose", copies }), { file: true })!.id).toBe("file");
    expect(screenOf(NEW({ at: "choose", copies }, "passphrase"))).toMatchObject({ id: "file", err: "passphrase" });
    expect(screenOf(NEW(wait))).toMatchObject({ id: "wait", code: "K" });
    expect(screenOf(NEW({ at: "connected" }))).toEqual({ id: "going", step: "connected" });
    expect(screenOf(NEW({ at: "receiving", got: 1, size: 2 }))).toEqual({ id: "going", step: "receiving", got: 1, size: 2 });
    expect(screenOf(NEW({ at: "checking" }))).toEqual({ id: "going", step: "checking" });
    expect(screenOf(NEW({ at: "checking" }), {}, 0, true)).toEqual({ id: "going", step: "opening" });
    expect(screenOf(NEW({ at: "starting" }))).toEqual({ id: "going", step: "starting" });
    expect(screenOf(NEW({ at: "arrived", from: "Old", entries: 1, redo: [] }))!.id).toBe("arrived");
  });

  test("a hand-over: still first, by hand once it takes long, and the question only when asked or from a backup", () => {
    expect(screenOf(NEW(got))).toEqual({ id: "going", step: "received" });
    expect(screenOf(NEW(got), {}, HAND_MS)!.id).toBe("stuck");
    expect(screenOf(NEW(got, "wrong_code"))).toEqual({ id: "stuck", wrong: true });
    expect(screenOf(NEW(got), { sure: true })).toMatchObject({ id: "sure", copy: false });
    expect(screenOf(NEW({ ...got, copy: true }))).toMatchObject({ id: "sure", copy: true });
    expect(screenOf(NEW({ ...got, copy: true }, "other_runs"))!.id).toBe("runs");
  });

  test("the old computer, state by state", () => {
    expect(screenOf(OLD({ at: "idle" }))).toBeUndefined();
    expect(screenOf(OLD({ at: "finishing", running: ["x"] }))).toMatchObject({ id: "leaving", step: 1, running: ["x"] });
    expect(screenOf(OLD({ at: "packing" }))).toMatchObject({ step: 2 });
    expect(screenOf(OLD({ at: "sending", sent: 1, size: 2 }))).toMatchObject({ step: 3, sent: 1, size: 2 });
    expect(screenOf(OLD({ at: "checking" }))).toMatchObject({ step: 3, checking: true });
    expect(screenOf(OLD({ at: "held" }, "broke_off"))).toMatchObject({ id: "held", why: "broke_off" });
    // The page asks only for the new code when it knows where it was going, also after a reload.
    expect(screenOf(OLD({ at: "held", address: "nas.local" }, "broke_off"))).toMatchObject({ address: "nas.local" });
    expect(screenOf(OLD({ at: "sending", sent: 1, size: 2, quiet: true }))).toMatchObject({ quiet: true });
    const left = { ...gone, taken: false, code: "ABCD" };
    expect(screenOf(OLD(left))).toMatchObject({ id: "leaving", step: 4 });
    expect(screenOf(OLD(left), {}, HAND_MS)).toEqual({ id: "untaken", code: "ABCD" });
    expect(screenOf(OLD(gone))!.id).toBe("gone");
    expect(screenOf(OLD(gone), { back: true })!.id).toBe("back");
    expect(screenOf(OLD(gone), { sure: true })!.id).toBe("lost");
    expect(screenOf(OLD(gone, "other_runs"), { sure: true })!.id).toBe("newruns");
  });

  test("every reason has a page in every state that can carry one, and its words in both languages", () => {
    for (const why of ALL) {
      for (const s of [NEW({ at: "choose", copies }, why), NEW(wait, why), NEW(got, why), OLD({ at: "held" }, why), OLD(gone, why)]) expect({ why, ok: !!screenOf(s) }).toEqual({ why, ok: true });
    }
    // What the address page may be told; the rest falls to "didn't work", never to a key.
    for (const l of ["zh", "en"] as const)
      for (const k of ["wrong_code", "expired", "unreachable", "older", "no_space", "not_home_network", "tasks_lent", "failed", "broke_off", "damaged"]) expect(arriveWords[l][`mv.err.${k}`]).toBeTruthy();
    expect((screenOf(NEW(wait, "expired")) as { said?: string }).said).toBeUndefined();
  });

  test("D1212: from a backup: the places, the look, what was found, and why not", () => {
    const at = { at: "choose", copies: [], places };
    expect(screenOf(NEW(at))).toEqual({ id: "choose" });
    expect(screenOf(NEW({ at: "choose", copies: [] }), { from: true })).toEqual({ id: "from", places: [], copies: [] }); // a server with no drive still starts from its bucket
    expect(screenOf(NEW(at), { from: true })).toEqual({ id: "from", places, copies: [] } as never);
    expect(screenOf(NEW({ at: "looking", place, asks: true }))).toEqual({ id: "going", step: "looking", place: "Google Drive", asks: true });
    const found = { at: "found", from: "Old", backups: [{ id: "1", at: "2026-12-28T03:12:00Z", bytes: 1 }] };
    expect(screenOf(NEW(found))).toMatchObject({ id: "found", from: "Old" });
    expect(screenOf(NEW(found, "damaged"))).toMatchObject({ id: "found", err: "damaged" });
    // A page opened after the try ended still knows which place it was about.
    for (const why of ["passphrase", "nothing", "not_there", "damaged", "failed"] as const)
      expect(screenOf({ ...NEW({ ...at, copies }), broke: { why, place } } as MoveView)).toMatchObject({ id: "from", err: why, picked: places[0] });
    // A place that isn't offered any more: chosen again from the list.
    expect(screenOf({ ...NEW({ at: "choose", copies: [], places: [] }), broke: { why: "not_there", place } } as MoveView)).toEqual({ id: "from", places: [], copies: [], err: "not_there" });
    // A file in Ducter's own folder keeps its own page.
    expect(screenOf(NEW({ ...at, copies }, "passphrase"))!.id).toBe("file");
  });

  test("both languages say the same things, with the same number of blanks, joined by no dots", () => {
    expect(Object.keys(arriveWords.en).sort()).toEqual(Object.keys(arriveWords.zh).sort());
    for (const [k, zh] of Object.entries(arriveWords.zh)) {
      expect({ k, n: arriveWords.en[k]!.split("%s").length }).toEqual({ k, n: zh.split("%s").length });
      expect(zh + arriveWords.en[k]).not.toContain(" · ");
    }
  });

  test("from connected to starting is one body, so nothing under the title comes in again", () => {
    const ids = [{ at: "connected" }, { at: "receiving", got: 0, size: 1 }, { at: "checking" }, got, { at: "starting" }].map((a) => bodyOf(screenOf(NEW(a))!));
    expect(new Set(ids).size).toBe(1);
  });

  test("D1256: a phone is told an address it can open, or none", () => {
    expect(phoneAddress("http://127.0.0.1:4711", "https://home.example.com/")).toBe("https://home.example.com");
    for (const here of ["http://127.0.0.1:4711", "http://localhost:4711/", "http://[::1]:4711"]) expect(phoneAddress(here)).toBeUndefined();
    expect(phoneAddress("http://localhost:4711", "http://127.0.0.1:4711")).toBeUndefined();
    expect(phoneAddress("http://192.168.1.20:4711/", "https://home.example.com")).toBe("http://192.168.1.20:4711");
  });

  test("a code and an address as people type them", () => {
    expect(codeTyped(" k7pm-3xqd r9tw ")).toBe("K7PM-3XQDR9TW");
    expect(addressTyped("192.168.1.20:7777")).toBe("http://192.168.1.20:7777");
    expect(addressTyped(" https://home.example/app/ ")).toBe("https://home.example");
    expect(loopback("http://127.0.0.1:7777")).toBe(true);
    expect(loopback("http://192.168.1.20:7777")).toBe(false);
  });
});
