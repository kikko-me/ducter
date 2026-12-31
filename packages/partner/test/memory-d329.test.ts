// D329: search before writing (supersede, never duplicate), Undo on the Noted line (archive, never
// delete; a replaced memory comes back), and the outbox when Mem is down. Against a STUB nmem and
// fake clients only, never the user's real Mem.
import { describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Bodies } from "../../protocol/src/index.ts";
import { createNmemClient, createPartner } from "../src/index.ts";
import { likeness, sameAs, type MemoryAdd, type MemoryClient } from "../src/memory.ts";
import { outboxKey, withOutbox } from "../src/outbox.ts";
import { FakeClock, fakeCore, fakeRunner } from "./fakes.ts";

const tmp = () => mkdtempSync(join(tmpdir(), "ducter-d329-test-"));

function stub(script: string) {
  const dir = tmp();
  const bin = join(dir, "nmem");
  writeFileSync(bin, `#!/bin/sh\ndir="${dir}"\nprintf '%s\\n' "$*" >> "${dir}/all"\n${script}\n`);
  chmodSync(bin, 0o755);
  return { bin, input: () => readFileSync(join(dir, "input"), "utf8"), calls: () => readFileSync(join(dir, "all"), "utf8").trim().split("\n") };
}

describe("search before writing", () => {
  test("likeness and sameAs: a restatement or the same topic is the same thing; another tool's never", () => {
    expect(likeness("周报周五下午发", "周报周五下午发")).toBe(1);
    expect(likeness("Weekly report day", "weekly report day!")).toBe(1);
    expect(likeness("周报周五下午发", "喜欢深色模式")).toBeLessThan(0.2);
    const hits = [
      { id: "a", title: "Weekly report goes out Friday", content: "Friday afternoon, to the product team.", source: "ducter" },
      { id: "b", title: "Weekly report goes out Friday", content: "x", source: "codex" },
      { id: "c", title: "Weekly report", content: "clipped…", source: "ducter" },
    ];
    expect(sameAs("Weekly report goes out Thursday", hits.slice(0, 2))?.id).toBe("a");
    expect(sameAs("Prefers dark mode", hits)).toBeUndefined();
    expect(sameAs("Weekly report goes out Thursday", hits.slice(1))?.id).toBe("c");
    expect(sameAs("Weekly report goes out Thursday", hits.slice(1, 2))).toBeUndefined();
    expect(
      sameAs("Production deploy", [
        { id: "sub", title: "Do not run production deploy on staging", source: "ducter" },
        { id: "exact", title: "Production deploy!", source: "ducter" },
      ])?.id,
    ).toBe("exact");
  });

  test("add: the partner's own earlier memory of the same thing is superseded, not duplicated", async () => {
    const s = stub(`case "$*" in
  *" m search "*) echo '{"memories":[{"id":"old1","title":"周报周五下午发","content":"周五下午发给产品组","source":"ducter","score":0.9}]}' ;;
  *" m add "*) cat >/dev/null; echo '{"id":"new1"}' ;;
  *) echo '{}' ;;
esac`);
    const r = await createNmemClient({ bin: s.bin }).add({ title: "周报周五下午发给产品组", content: "改成发给产品组和设计组", provenance: { persona: "default", logSeq: 4 } });
    expect(r).toEqual({ ok: true, id: "new1", replaced: { id: "old1", title: "周报周五下午发" } });
    expect(s.calls().some((c) => c.startsWith("--json m supersede --reason Said again in Ducter -- old1 new1"))).toBe(true);
    // Nothing alike: a plain save, no supersede.
    const n = stub(`case "$*" in *" m search "*) echo '{"memories":[{"id":"o","title":"喜欢深色模式","content":"x","source":"ducter"}]}' ;; *) cat >/dev/null; echo '{"id":"n2"}' ;; esac`);
    expect(await createNmemClient({ bin: n.bin }).add({ title: "周报周五发", content: "c", provenance: { persona: "p" } })).toEqual({ ok: true, id: "n2" });
    expect(n.calls().some((c) => c.includes("supersede"))).toBe(false);
  });

  test("clipped content can be superseded and Undo restores full words", async () => {
    const words = "full words ".repeat(40).trim();
    const s = stub(`verb="$3"
if [ "$verb" = add ]; then cat > "$dir/input"; fi
case "$verb" in
  search) echo '${JSON.stringify({ memories: [{ id: "old", title: "Weekly report", content: words, source: "ducter" }] })}' ;;
  show) echo '${JSON.stringify({ id: "old", title: "Weekly report", content: words })}' ;;
  add) echo '{"id":"new"}' ;;
  *) echo '{}' ;;
esac`);
    const c = createNmemClient({ bin: s.bin });
    const found = await c.search("Weekly report", 5);
    expect(found.ok && found.hits[0]?.content.endsWith("…")).toBe(true);
    expect(await c.add({ title: "Weekly report", content: "updated", provenance: { persona: "p" } })).toMatchObject({ replaced: { id: "old" } });
    expect(await c.archive!("new")).toBe(true);
    expect(await c.restore!("old", { persona: "p" })).toBe(true);
    expect(s.input()).toBe(words);
    expect(s.calls().some((call) => call.includes(" m show "))).toBe(true);
  });

  test("long titles compare in full without a show", async () => {
    const prefix = "a".repeat(79);
    const title = prefix + "b".repeat(200);
    for (const [oldTitle, match] of [[prefix + "c".repeat(200), false], [title, true]] as const) {
      const s = stub(`case "$3" in
  search) echo '${JSON.stringify({ memories: [{ id: "old", title: oldTitle, source: "ducter" }] })}' ;;
  add) cat >/dev/null; echo '{"id":"new"}' ;;
  *) echo '{}' ;;
esac`);
      const r = await createNmemClient({ bin: s.bin }).add({ title, content: "words", provenance: { persona: "p" } });
      expect(r.ok && !!r.replaced).toBe(match);
      if (r.ok && r.replaced) expect(r.replaced.title).toBe(prefix + "…");
      expect(s.calls().some((call) => call.includes(" m show "))).toBe(false);
    }
  });

  test("implicit matches stay in the written space and never supersede the new id", async () => {
    const cases = [
      { added: "space-work", hit: "space-shared", identity: { agentId: "agent", space: "Work" }, match: false },
      { added: "space-work", hit: "space-work", identity: { agentId: "agent", space: "Work" }, match: true },
      { added: "personal-1", hit: "personal-1", identity: { agentId: "agent" }, match: true },
      { added: "personal-1", hit: "lane-1", identity: { agentId: "agent", lane: "lane-1" }, match: false },
      { added: "space-work", hit: "space-work", identity: { agentId: "agent" }, match: false, self: true },
    ];
    for (const c of cases) {
      const s = stub(`case "$3" in
  search) echo '${JSON.stringify({ memories: [{ id: c.self ? "new" : "old", title: "Weekly report", source: "ducter", space_id: c.hit }] })}' ;;
  add) cat >/dev/null; echo '${JSON.stringify(c.added === "space-work" ? { id: "new", space_id: c.added } : { id: "new", memory: { space_id: c.added } })}' ;;
  *) echo '{}' ;;
esac`);
      const r = await createNmemClient({ bin: s.bin, identity: () => c.identity }).add({ title: "Weekly report", content: "words", provenance: { persona: "p" } });
      expect(r.ok && !!r.replaced).toBe(c.match);
      expect(s.calls().some((call) => call.includes(" m supersede "))).toBe(c.match);
    }
  });

  test("deduplication searches only the write scope while recall includes the lane", async () => {
    const hits = Array.from({ length: 5 }, (_, i) => ({ id: `old${i}`, title: i === 4 ? "Weekly report" : "Unrelated", source: "ducter", score: 0.1 }));
    const s = stub(`case "$3" in
  search) case "$*" in *"--space-id"*) echo '${JSON.stringify({ memories: [{ id: "lane", title: "Weekly report", source: "ducter", score: 1 }] })}' ;; *) echo '${JSON.stringify({ memories: hits })}' ;; esac ;;
  add) cat >/dev/null; echo '{"id":"new"}' ;;
  *) echo '{}' ;;
esac`);
    const c = createNmemClient({ bin: s.bin, identity: () => ({ agentId: "agent", lane: "lane-1" }) });
    expect(await c.add({ title: "Weekly report", content: "words", provenance: { persona: "p" } })).toMatchObject({ replaced: { id: "old4" } });
    expect(s.calls().filter((call) => call.includes(" m search ")).every((call) => !call.includes("--space-id"))).toBe(true);
    expect(s.calls().some((call) => call.includes(" m supersede ") && call.includes("old4 new"))).toBe(true);
    const recall = await c.search("Weekly report", 5);
    expect(recall.ok && recall.hits.some((hit) => hit.id === "lane")).toBe(true);
    const searches = s.calls().filter((call) => call.includes(" m search "));
    expect(searches).toHaveLength(3);
    expect(searches.filter((call) => call.includes("--space-id lane-1"))).toHaveLength(1);
  });

  test("known added space requires a valid matching hit space, and missing/invalid added space fails closed", async () => {
    for (const added of [{ id: "new", spaceId: "work" }, { id: "new", memory: { space_id: "work" } }, { id: "new", memory: { spaceId: "work" } }]) {
      for (const [space, match] of [[{}, false], [{ space_id: "invalid space" }, false], [{ space_id: ".." }, false], [{ space_id: "-work" }, false], [{ space_id: "other" }, false], [{ spaceId: "work" }, true], [{ space_id: "work" }, true]] as const) {
        const s = stub(`case "$3" in
  search) echo '${JSON.stringify({ memories: [{ id: "old", title: "Weekly report", source: "ducter", ...space }] })}' ;;
  add) cat >/dev/null; echo '${JSON.stringify(added)}' ;;
  *) echo '{}' ;;
esac`);
        const r = await createNmemClient({ bin: s.bin }).add({ title: "Weekly report", content: "words", provenance: { persona: "p" } });
        expect(r.ok && !!r.replaced).toBe(match);
        expect(s.calls().some((call) => call.includes(" m supersede "))).toBe(match);
      }
    }
    for (const added of [{ id: "new" }, { id: "new", space_id: "" }, { id: "new", space_id: "invalid space" }, { id: "new", space_id: ".." }, { id: "new", memory: { space_id: "-bad" } }]) {
      const s = stub(`case "$3" in
  search) echo '{"memories":[{"id":"old","title":"Weekly report","source":"ducter","space_id":"space-shared"}]}' ;;
  add) cat >/dev/null; echo '${JSON.stringify(added)}' ;;
  *) echo '{}' ;;
esac`);
      const r = await createNmemClient({ bin: s.bin }).add({ title: "Weekly report", content: "words", provenance: { persona: "p" } });
      expect(r).toEqual({ ok: true, id: "new" });
      expect(s.calls().some((call) => call.includes(" m supersede "))).toBe(false);
    }
  });

  test("numeric ids match symmetrically and cannot supersede themselves", async () => {
    const s = stub(`case "$3" in
  search) echo '{"memories":[{"id":42,"title":"Weekly report","source":"ducter"},{"id":41,"title":"Weekly report","source":"ducter"}]}' ;;
  add) cat >/dev/null; echo '{"id":42}' ;;
  *) echo '{}' ;;
esac`);
    const r = await createNmemClient({ bin: s.bin }).add({ title: "Weekly report", content: "words", provenance: { persona: "p" } });
    expect(r).toMatchObject({ ok: true, id: "42", replaced: { id: "41" } });
    expect(s.calls().some((call) => call.includes(" m supersede ") && call.includes("41 42"))).toBe(true);
  });

  test("malformed titles and unstringifiable hit fields are ignored without failing the save", async () => {
    for (const hit of [{ id: "old", title: { foo: 1 }, source: "ducter" }, { id: "old", title: { toString: null }, content: { toString: null }, source: "ducter" }]) {
      const s = stub(`case "$3" in
  search) echo '${JSON.stringify({ memories: [hit] })}' ;;
  add) cat >/dev/null; echo '{"id":"new"}' ;;
  *) echo '{}' ;;
esac`);
      const r = await createNmemClient({ bin: s.bin }).add({ title: "[object Object]", content: "words", provenance: { persona: "p" } });
      expect(r).toEqual({ ok: true, id: "new" });
      expect(s.calls().some((call) => call.includes(" m supersede "))).toBe(false);
    }
  });

  test("a search that fails is no reason not to save", async () => {
    const s = stub(`case "$*" in *" m search "*) echo boom >&2; exit 1 ;; *) cat >/dev/null; echo '{"id":"n3"}' ;; esac`);
    expect(await createNmemClient({ bin: s.bin }).add({ title: "t1234", content: "c", provenance: { persona: "p" } })).toEqual({ ok: true, id: "n3" });
  });
});

describe("Undo", () => {
  test("archive and restore: undo archives (never deletes); the replaced one is written back from its own words", async () => {
    const s = stub(`case "$*" in
  *" m show "*) echo '{"id":"old1","title":"周报周五下午发","content":"周五下午发给产品组","importance":0.7}' ;;
  *" m add "*) cat >/dev/null; echo '{"id":"back1"}' ;;
  *) echo '{}' ;;
esac`);
    const c = createNmemClient({ bin: s.bin });
    expect(await c.archive!("new1")).toBe(true);
    expect(await c.restore!("old1", { persona: "default" })).toBe(true);
    const calls = s.calls();
    expect(calls[0]).toBe("--json m archive --reason Undone in Ducter -- new1");
    expect(calls.some((x) => x.includes(" m delete") || x.includes(" m forget"))).toBe(false);
    expect(calls.some((x) => x.startsWith("--json m add --stdin --title=周报周五下午发 -i 0.70"))).toBe(true);
    // A restore writes as is: no search beside it.
    expect(calls.filter((x) => x.includes(" m search ")).length).toBe(0);
  });
});

describe("the outbox", () => {
  test("Mem down keeps the save under its key; it goes in with that key when Mem answers; a dropped one never does", async () => {
    const dir = tmp();
    let up = false;
    const seen: MemoryAdd[] = [];
    const inner: MemoryClient = {
      search: async () => (up ? { ok: true, hits: [] } : { ok: false, reason: "unavailable", message: "down" }),
      add: async (m) => {
        if (!up) return { ok: false, reason: "unavailable", message: "down" };
        seen.push(m);
        return { ok: true, id: m.id ?? "x" };
      },
    };
    let changes = 0;
    const box = withOutbox(inner, { file: join(dir, "mem-outbox.json"), everyMs: 0, onChange: () => changes++ });
    const a = { title: "周报周五发", content: "c", provenance: { persona: "default", logSeq: 3 } };
    expect(await box.add(a)).toEqual({ ok: true, waiting: outboxKey(a) });
    expect(outboxKey(a)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(await box.add(a)).toEqual({ ok: true, waiting: outboxKey(a) }); // the same save waits once
    const b = (await box.add({ ...a, title: "另一件" })) as { waiting: string };
    expect(box.waiting().size).toBe(2);
    expect(box.drop(b.waiting)).toBe(true);
    // Read again from disk (the home restarted), it still waits.
    const again = withOutbox(inner, { file: join(dir, "mem-outbox.json"), everyMs: 0 });
    expect([...again.waiting()]).toEqual([outboxKey(a)]);
    up = true;
    await again.search("q", 1); // a call that works sends what waits
    await again.flush();
    expect(seen.map((m) => [m.title, m.id, m.plain])).toEqual([["周报周五发", outboxKey(a), true]]);
    expect(again.waiting().size).toBe(0);
    expect(again.idOf(outboxKey(a))).toBe(outboxKey(a));
    expect(changes).toBeGreaterThan(0);
    // Not installed is not "down": nothing waits for a Mem that isn't there.
    const none = withOutbox({ ...inner, add: async () => ({ ok: false, reason: "not_configured", message: "" }) }, { file: join(dir, "b.json"), everyMs: 0 });
    expect(await none.add(a)).toMatchObject({ ok: false, reason: "not_configured" });
    box.stop();
    again.stop();
    none.stop();
  });

  test("D1264: a server error keeps the save, whatever its page says; one Mem refuses is told at once, never queued in front of the rest", async () => {
    const dir = tmp();
    const s = stub(`cat >/dev/null; cat "${dir}/says" >&2; [ -s "${dir}/says" ] && exit 1; echo '{"id":"m1"}'`);
    const say = (words: string) => writeFileSync(join(dir, "says"), words);
    const box = withOutbox(createNmemClient({ bin: s.bin }), { file: join(dir, "outbox.json"), everyMs: 0 });
    const m = (title: string): MemoryAdd => ({ title, content: title, provenance: { persona: "p" }, plain: true });
    // An error page may hold any number or word: a 5xx is Mem away, never "not signed in".
    say("error: /memories returned 500: Error proxying request (ref 401-403, api key pool)");
    expect(await box.add(m("one"))).toMatchObject({ ok: true, waiting: expect.any(String) });
    say("error: /memories returned 429: too many requests");
    expect(await box.add(m("two"))).toMatchObject({ ok: true, waiting: expect.any(String) });
    say("error: /memories returned 422: title too long");
    expect(await box.add(m("three"))).toMatchObject({ ok: false, reason: "rejected" });
    expect(box.waiting().size).toBe(2);
    say("");
    expect(await box.flush()).toBe(2);
    expect(box.waiting().size).toBe(0);
    box.stop();
  });

  test("Mem refuses the key itself: once more without it", async () => {
    let up = false;
    const tries: (string | undefined)[] = [];
    const inner: MemoryClient = {
      search: async () => ({ ok: true, hits: [] }),
      add: async (m) => {
        if (!up) return { ok: false, reason: "unavailable", message: "down" };
        tries.push(m.id);
        return m.id ? { ok: false, reason: "rejected", message: "bad id" } : { ok: true, id: "mem-7" };
      },
    };
    const box = withOutbox(inner, { file: join(tmp(), "o.json"), everyMs: 0 });
    const a = { title: "t", content: "c", provenance: { persona: "p", logSeq: 1 } };
    await box.add(a);
    up = true;
    await box.flush();
    await box.flush();
    expect(tries).toEqual([outboxKey(a), undefined]);
    expect(box.idOf(outboxKey(a))).toBe("mem-7");
  });
});

describe("the partner", () => {
  test("a save while Mem is down waits (its line says so); Undo drops a waiting one and archives a saved one, its replaced memory back", async () => {
    let up = false;
    const done: string[] = [];
    const memory: MemoryClient = {
      search: async () => ({ ok: true, hits: [] }),
      add: async () => (up ? { ok: true, id: "mem-1", replaced: { id: "old", title: "旧的" } } : { ok: false, reason: "unavailable", message: "down" }),
      archive: async (id) => (done.push(id), true),
      restore: async (id) => (done.push(`restore:${id}`), true),
    };
    let hooks: any;
    const clock = new FakeClock();
    const fc = fakeCore(clock, tmp());
    (fc.core as any).settings = { get: () => ({ memory: true }), setForgetter() {}, setMemState() {}, setMemHooks: (h: unknown) => (hooks = h), memChanged() {} };
    const fr = fakeRunner(async (_i, s) => {
      await fc.callTool("memory_add", { title: "周报周五发", content: "周五下午发", said: "周报周五发" });
      s.say("好。");
      s.end();
    });
    fr.bindCards(fc.cards);
    const partner = createPartner(fc.core, fr.runner, { now: clock.now, persistState: false, onError: () => {}, memory, outboxEveryMs: 0 });
    partner.onTrigger(fc.core.log.append({ stream: "channel", origin: "user", kind: "user_msg", body: { text: "记住：周报周五发" } }));
    await partner.idle();
    const noted = fc.events.find((e) => e.kind === "memory_noted")!.body as Bodies["memory_noted"];
    expect(typeof noted.waiting).toBe("string");
    expect(hooks.waiting().has(noted.waiting)).toBe(true);
    expect(await hooks.undo(noted)).toBe(true);
    expect(hooks.waiting().size).toBe(0);
    expect(done).toEqual([]); // it never reached Mem
    up = true;
    expect(await hooks.undo({ title: "周报周五发", memoryId: "mem-1", replaced: { id: "old", title: "旧的" } })).toBe(true);
    expect(done).toEqual(["mem-1", "restore:old"]);
    await partner.close();
  });
});
