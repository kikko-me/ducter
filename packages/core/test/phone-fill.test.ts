// D1191: what the person saved, filled in an app on a phone, through the real core (cards, answers,
// Log, the clients' socket) with a fake phone: the first use in each app asks once, by the app the
// phone names; a card only after a Go for that app; nothing in a browser app; what was filled is
// hidden in every later read and never pictured; no secret in the Log or any answer.
import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import type { Bodies } from "@ducter/protocol";
import type { PhoneDevice } from "../src/android/device.ts";
import { parseDump, screenText } from "../src/android/screen.ts";
import { registerPhoneTools } from "../src/android/tools.ts";
import { startCore, type Core } from "../src/core.ts";
import { siteNamesApp, type PhonePlace } from "../src/saved/phone.ts";
import { tempDir } from "./helpers.ts";

const PAN = "4242424242424242";
const PASSWORD = "correct-horse-battery-staple-9";
const CVC = "737";
const CERT = "ab".repeat(32);

type F = { text?: string; password?: boolean; button?: boolean; plain?: boolean; web?: boolean };
let fields: F[] = [];
let place: PhonePlace;
let typed: { app: string; value: string }[] = [];
let taps = 0;
let recording = false;
let links: unknown;
let core: Core;
let td: ReturnType<typeof tempDir>;
const answers: string[] = [];
const ctx = { role: "task" as const, taskId: "t1" };

const box = (i: number) => [0, i * 100, 720, i * 100 + 80] as const;
const xml = () => {
  const node = (f: F, i: number) => {
    const [l, t, r, b] = box(i);
    return `<node text="${f.password ? "" : (f.text ?? "")}" resource-id="x:id/f${i}" class="${f.button ? "android.widget.Button" : f.plain ? "android.widget.TextView" : "android.widget.EditText"}" package="${place.app}" clickable="${!f.plain}" password="${!!f.password}" bounds="[${l},${t}][${r},${b}]" />`;
  };
  const all = fields.map((f, i) => (f.web ? `<node class="android.webkit.WebView" package="${place.app}" bounds="[0,0][720,1600]">${node(f, i)}</node>` : node(f, i))).join("");
  return `<?xml version='1.0' ?><hierarchy>${all}</hierarchy>`;
};
const device = {
  ensure: async () => {},
  touch() {},
  screen: async () => parseDump(xml()),
  jpeg: async () => new Uint8Array([0xff, 0xd8, 1]),
  front: async () => place.app,
  size: async () => ({ width: 720, height: 1600 }),
  tap: async () => void taps++,
  text: async () => {},
  key: async () => {},
  place: async () => place,
  fill: async (a: { app: string; bounds: readonly number[]; value: string }) => {
    const i = Math.round(a.bounds[1]! / 100);
    typed.push({ app: a.app, value: a.value });
    fields[i]!.text = /^\d{16}$/.test(a.value) ? a.value.replace(/(\d{4})(?=\d)/g, "$1 ") : a.value;
  },
} as unknown as PhoneDevice;

const call = async (name: string, args: object = {}) => {
  const r = await core.mcp.call(ctx, name, args).catch((e: Error) => (answers.push(e.message), Promise.reject(e)));
  answers.push(typeof r === "string" ? r : JSON.stringify(r));
  return typeof r === "string" ? r : JSON.stringify(r);
};
const last = () => core.log.read({ fromSeq: 0, limit: 10_000, kinds: ["decision"] }).map((e) => e.body as Bodies["decision"]).at(-1)!;
const cards = () => core.log.read({ fromSeq: 0, limit: 10_000, kinds: ["decision"] }).length;
const answer = (option: "go" | "hold", cvc?: string) => {
  const id = last().decisionId;
  if (cvc) core.autofill.fill!.holdCvc(id, cvc);
  core.decisions.decide(id, option);
};
const app = (id: string, name: string, browser = false): PhonePlace => ({ app: id, name, certs: [CERT], browser });

beforeEach(() => {
  td = tempDir();
  typed = [];
  taps = 0;
  recording = false;
  links = undefined;
  answers.length = 0;
  place = app("com.example.forge", "Forge");
  fields = [{ text: "Email" }, { password: true }, { text: "Continue", button: true }];
  core = startCore({ dataDir: td.dir, port: 0, push: false, browser: false, ownPhone: false });
  core.log.append({ stream: "task:t1", origin: "partner", kind: "task_open", body: { taskId: "t1", title: "Dinner for two", project: "", place: { kind: "none" }, harness: "codex", brief: "Book it.", needs: { phone: "mine" } } as never });
  const saved = core.autofill.attachPhone((id) => id === "t1", (async () => (links === undefined ? new Response("", { status: 404 }) : Response.json(links))) as unknown as typeof fetch);
  registerPhoneTools({ mcp: core.mcp, device, log: core.log, tasks: core.tasks, attached: () => true, blind: () => false, evidenceDir: () => td.dir, on: () => ({ device: "d1", name: "Pixel Fold" }), settleMs: 1, saved, recording: () => recording });
  // What is saved has fixed ids: a random one held the card's three digits by chance (fd6d737eb62e).
  let n = 0;
  const ids = spyOn(crypto, "randomUUID").mockImplementation(() => `5a5a5a5a-000${++n}-4000-8000-000000000000`);
  const s = core.autofill.store;
  s.put({ kind: "signin", site: "forge.example.com", username: "ada@example.com", password: PASSWORD });
  s.put({ kind: "card", name: "Ada Lovelace", number: PAN, expMonth: 8, expYear: 2029 });
  s.put({ kind: "detail", values: { name: "Ada Lovelace", passport_number: "E12345678" } });
  ids.mockRestore();
});
afterEach(async () => {
  const all = JSON.stringify(core.log.read({ fromSeq: 0, limit: 100_000 })) + answers.join("\n");
  for (const x of [PAN, PASSWORD, "E12345678", "4242 4242"]) expect(all).not.toContain(x);
  // Made-up ids (d_737e66d060) hold any three digits now and then: they are taken out first.
  const noIds = all.replace(/\b[a-z]+_[0-9a-f]{8,}\b|\b[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/g, "");
  expect(noIds).not.toMatch(new RegExp(`(^|[^0-9.])${CVC}([^0-9Z]|$)`));
  await core.stop();
  td.cleanup();
});

describe("a sign-in in an app", () => {
  test("saved_list speaks of the phone's tools; the first use asks once, then it fills, and the app is remembered", async () => {
    expect(await call("saved_list")).toContain("phone_fill");
    expect(answers.at(-1)).not.toContain("browser_");
    await call("phone_look");
    expect(await call("phone_fill", { ref: 2, use: "signin:forge.example.com", part: "password" })).toContain("asked to OK");
    expect(last().fill).toMatchObject({ site: "Forge", kind: "signin", app: { id: "com.example.forge", name: "Forge", phone: "Pixel Fold", of: "forge.example.com", known: false } });
    expect(await call("phone_fill", { ref: 1, use: "signin:forge.example.com" })).toContain("already being asked");
    expect(cards()).toBe(1);
    expect(typed).toEqual([]);
    answer("go");
    expect(await call("phone_fill", { ref: 1, use: "signin:forge.example.com" })).toContain("Filled [1]");
    expect(await call("phone_fill", { ref: 2, use: "signin:forge.example.com", part: "password" })).toContain("Filled [2]");
    expect(typed).toEqual([{ app: "com.example.forge", value: "ada@example.com" }, { app: "com.example.forge", value: PASSWORD }]);
    expect(cards()).toBe(1);
    // Show password: the field is a plain one now, and still says nothing.
    fields[1]!.password = false;
    expect(await call("phone_look")).toContain("(filled from saved; hidden)");
    await expect(call("phone_screenshot")).rejects.toThrow(/No picture/);
    expect(core.autofill.store.view().uses.map((u) => [u.what, u.site])).toContainEqual(["filled", "Forge"]);
  });

  test("the site naming the app as its own is said on the card; the same id signed by another asks again", async () => {
    links = [{ relation: ["delegate_permission/common.get_login_creds"], target: { namespace: "android_app", package_name: "com.example.forge", sha256_cert_fingerprints: [CERT.toUpperCase().match(/../g)!.join(":")] } }];
    await call("phone_look");
    await call("phone_fill", { ref: 1, use: "signin:forge.example.com" });
    expect(last().fill!.app!.known).toBe(true);
    answer("go");
    place = { ...place, certs: ["cd".repeat(32)] };
    await call("phone_look");
    expect(await call("phone_fill", { ref: 1, use: "signin:forge.example.com" })).toContain("asked to OK");
    expect(last().fill!.app!.known).toBe(false);
    expect(typed).toEqual([]);
  });

  test("Not now fills nothing, and the next try asks again", async () => {
    await call("phone_look");
    await call("phone_fill", { ref: 1, use: "signin:forge.example.com" });
    answer("hold");
    expect(await call("phone_fill", { ref: 1, use: "signin:forge.example.com" })).toContain("asked to OK");
    expect(typed).toEqual([]);
  });

  test("a browser on the phone gets nothing, by the phone's word or by its id", async () => {
    for (const p of [app("com.example.surf", "Surf", true), app("com.android.chrome", "Chrome")]) {
      place = p;
      await call("phone_look");
      await expect(call("phone_fill", { ref: 1, use: "signin:forge.example.com" })).rejects.toThrow(/browser/);
      await expect(call("phone_ask_to_pay", { use: "card:visa-4242", amount: "5", currency: "USD" })).rejects.toThrow(/browser/);
    }
    expect(cards()).toBe(0);
  });

  test("a web page inside an app: the card says so, and its OK isn't kept", async () => {
    fields[0]!.web = true;
    await call("phone_look");
    await call("phone_fill", { ref: 1, use: "signin:forge.example.com" });
    expect(last().fill!.app).toMatchObject({ web: true });
    answer("go");
    expect(await call("phone_fill", { ref: 1, use: "signin:forge.example.com" })).toContain("Filled");
    // The app's own field is another matter: that asks for itself.
    fields[0] = { text: "Email" };
    await call("phone_look");
    expect(await call("phone_fill", { ref: 1, use: "signin:forge.example.com" })).toContain("asked to OK");
  });
});

describe("details and cards", () => {
  test("a readable detail needs no OK; a private one asks per app", async () => {
    await call("phone_look");
    expect(await call("phone_fill", { ref: 1, use: "me.name" })).toContain("Filled");
    expect(await call("phone_fill", { ref: 1, use: "me.passport_number" })).toContain("asked to OK");
    answer("go");
    expect(await call("phone_fill", { ref: 1, use: "me.passport_number" })).toContain("Filled");
    expect(await call("phone_look")).toContain("hidden");
  });

  test("one Pay card for the app: fills it, covers its pay button, and nothing else", async () => {
    place = app("com.example.foodora", "Foodora");
    fields = [{ text: "Card number" }, { text: "MM/YY" }, { text: "CVC" }, { text: "Pay $42.00", button: true }, { text: "Top up", button: true }, { text: "Send", button: true }];
    await call("phone_look");
    await expect(call("phone_fill", { ref: 1, use: "card:visa-4242" })).rejects.toThrow(/phone_ask_to_pay/);
    await expect(call("phone_tap", { ref: 4 })).rejects.toThrow(/Go first/);
    await call("phone_ask_to_pay", { use: "card:visa-4242", amount: "42.00", currency: "usd", what: "Dinner" });
    expect(last().pay).toMatchObject({ site: "Foodora", amount: "42.00", currency: "USD", last4: "4242", firstHere: true, app: { id: "com.example.foodora", phone: "Pixel Fold" } });
    answer("go", CVC);
    await call("phone_fill", { ref: 1, use: "card:visa-4242" });
    await call("phone_fill", { ref: 2, use: "card:visa-4242", part: "exp" });
    await call("phone_fill", { ref: 3, use: "card:visa-4242", part: "cvc" });
    expect(typed.map((t) => t.value)).toEqual([PAN, "08/29", CVC]);
    // The number in the app's own drawing of the card, and in boxes of four.
    fields.push({ text: "VISA 4242 4242 4242 4242 Ada", plain: true });
    expect(await call("phone_look")).toContain("hidden: it shows");
    await expect(call("phone_look", { picture: true })).rejects.toThrow(/No picture/);
    await expect(call("phone_tap", { ref: 5 })).rejects.toThrow(/Go first/);
    await expect(call("phone_tap", { ref: 6 })).rejects.toThrow(/Go first/);
    await call("phone_tap", { ref: 4 });
    expect(taps).toBe(1);
    // Another app gets nothing from that Go.
    place = app("com.example.other", "Foodora");
    fields = [{ text: "Card number" }, { text: "Pay", button: true }];
    await call("phone_look");
    await expect(call("phone_fill", { ref: 1, use: "card:visa-4242" })).rejects.toThrow(/phone_ask_to_pay/);
    await expect(call("phone_tap", { ref: 2 })).rejects.toThrow(/Go first/);
    // The screen moved on: pictures again.
    expect(await call("phone_screenshot")).toContain(".jpg");
  });

  test("nothing while the screen is recorded, nor in a bank, nor when the field moved", async () => {
    await call("phone_look");
    recording = true;
    await expect(call("phone_fill", { ref: 1, use: "me.name" })).rejects.toThrow(/recorded/);
    recording = false;
    fields[0]!.text = "Search";
    await expect(call("phone_fill", { ref: 1, use: "me.name" })).rejects.toThrow(/changed/);
    await expect(call("phone_fill", { ref: 3, use: "me.name" })).rejects.toThrow(/isn't a field/);
    place = app("com.example.bank.app", "A bank");
    await expect(call("phone_fill", { ref: 1, use: "me.name" })).rejects.toThrow();
    expect(typed).toEqual([]);
  });
});

test("an empty field is named by its hint, told also once it holds something", () => {
  const line = (text: string) => screenText(parseDump(`<hierarchy><node text="${text}" hint="Card number" class="android.widget.EditText" package="a.b" bounds="[0,0][100,80]" /></hierarchy>`));
  expect(line("")).toContain('[1] field "" (its hint: "Card number")');
  expect(line("42")).toContain('[1] field "42" (its hint: "Card number")');
});

test("a site is asked by https alone, without following it elsewhere; no answer is no answer", async () => {
  const seen: string[] = [];
  const f = (async (u: string, i: RequestInit) => (seen.push(u), expect(i.redirect).toBe("manual"), new Response("", { status: 302 }))) as unknown as typeof fetch;
  expect(await siteNamesApp("forge.example.com", "a.b", [CERT], f)).toBeUndefined();
  expect(seen.every((u) => u.startsWith("https://"))).toBe(true);
  expect(await siteNamesApp("localhost", "a.b", [CERT], f)).toBeUndefined();
  expect(await siteNamesApp("10.0.0.2", "a.b", [CERT], f)).toBeUndefined();
});
