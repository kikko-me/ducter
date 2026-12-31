// settings-mem-r1: Memory and Agent messaging, said once. The memory head says what it keeps once the
// page lists it; the switch keeps its name when off; agents whose plugin isn't read yet are names under
// a head that says so; a question that didn't go says it in its line only; nothing-come-yet is said in
// 来往, never again at the foot. The words are the Mac's (memory.go), key for key.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { strings } from "../src/i18n.ts";

const src = (f: string) => readFileSync(join(import.meta.dir, "../src", f), "utf8");

async function setup() {
  const { A } = await import("../src/app.ts");
  const h = await import("../src/settings-home.tsx");
  A.L = strings("zh");
  A.send = () => {};
  A.S.welcomed = true;
  A.S.personaName = "Ducter";
  A.settings = { name: "Ducter", memory: true } as any;
  A.connections = [];
  A.devices = [];
  return { A, h };
}

describe("Memory's head says what is true once the list shows (settings-mem-r1)", () => {
  test("noted lines on the page: what it keeps, even before Mem's glance arrives", async () => {
    const { A, h } = await setup();
    A.mem = { state: "connected", noted: [{ id: "n1", text: "周报每周五下午发", at: new Date().toISOString() }] } as any;
    expect(h.paneSay("memory")).toBe(strings("zh").t("say.memory.on"));
    A.mem = { state: "connected", noted: [] } as any;
    expect(h.paneSay("memory")).toBe(strings("zh").t("say.memory.connected"));
    A.mem = { state: "connected", noted: [], glance: { about: [] } } as any;
    expect(h.paneSay("memory")).toBe(strings("zh").t("say.memory.empty"));
  });
});

describe("said once (settings-mem-r1)", () => {
  test("the memory switch keeps its name when off; off is said in its line", () => {
    expect(src("memory.tsx")).toContain(`name={t("mem.hero.on")}`);
    for (const lang of ["zh", "en"] as const) {
      expect(strings(lang).t("mem.hero.off")).toBe("mem.hero.off");
      expect(strings(lang).t("mem.off.line")).toMatch(lang === "zh" ? /^关着：/ : /^Off: /);
    }
  });

  test("agents not read yet are names; a failed question says it once; no second nothing-yet at the foot", () => {
    const m = src("memory.tsx");
    expect(m).toContain(`bridged.every((r) => standing(r) === "unknown")`);
    expect(m).toContain(`const line = unread ? undefined :`);
    expect(m).toContain(`o.kind === "notsent" && (st === "failed" || st === "unconfirmed")`);
    expect(m).toContain(`o.state === "unconfirmed") return { text: t("peers.out.unconfirmed")`); // D1265: never "didn't go"
    expect(m).toContain(`b?.state === "connected" && b.lastArrival ? <GFoot`);
  });

  test("the Mac reads the same keys", () => {
    const go = readFileSync(join(import.meta.dir, "../../desktop/internal/i18n/memory.go"), "utf8");
    expect(go).not.toContain(`"mem.hero.off"`);
    expect(go).toContain(`"mem.off.line":              "${strings("zh").t("mem.off.line")}"`);
  });
});
