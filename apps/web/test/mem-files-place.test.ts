// D803 (D575 (c)): Settings › Memory says where files kept in Nowledge Mem go from now on, by Mem's
// own name, and changes it with D575's own question (the same words as under a file). A change counts
// for future saves only and says so in one line; Mem not read says the real state with a live retry,
// never a dead control. The same words as the Mac's (apps/desktop/internal/i18n/memfiles.go).
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { MemFilesPlace } from "@ducter/protocol";
import { strings } from "../src/i18n.ts";
import { memFilesWords } from "../src/i18n-memfiles.ts";
import { chooseFilesPlace, filesPlaceLook, filesPlaceSaid } from "../src/mem-place.ts";
import { memKeepWire } from "../src/mem-keep-state.ts";

const zh = strings("zh");
const en = strings("en");
// keepClauses joins words with U+2060 and U+200B (D556, D583); the words are read without them.
const plain = (l: { line: string }) => ({ ...l, line: l.line.replace(/[\u2060\u200b]/g, "").replace(/[\u00a0\u202f]/g, " ") });
const everyone = { label: "Everyone", readers: 10, personal: true };

test("where they go now, by Mem's own name; a change offered only when there is another place", () => {
  const mine: MemFilesPlace = { state: "here", label: "Only me", readers: 1, mine: true, choice: { ...everyone, pick: "personal" } };
  expect(plain(filesPlaceLook(zh, mine))).toEqual({ line: "「Only me」，只有你能看到。", act: "change", ask: mine.choice });
  expect(plain(filesPlaceLook(en, mine)).line).toBe("“Only me”, which only you can read.");
  const shared: MemFilesPlace = { state: "here", label: "Everyone", readers: 10, choice: { ...everyone, pick: "shared" } };
  expect(plain(filesPlaceLook(zh, shared))).toMatchObject({ line: "「Everyone」，10 人能看到。", act: "change" });
  expect(plain(filesPlaceLook(en, shared)).line).toBe("“Everyone”, seen by 10 people.");
  // Only Mem's shared Space exists: said, nothing to switch to.
  expect(plain(filesPlaceLook(zh, { state: "here", label: "Everyone", choice: { label: "Everyone", personal: false, pick: "shared" } }))).toEqual({ line: "「Everyone」，别人也能看到。" });
  // Mem's own personal target: nothing to choose; nameless when Mem gave no name.
  expect(plain(filesPlaceLook(zh, { state: "here", label: "Only me", readers: 1, mine: true }))).toEqual({ line: "「Only me」，只有你能看到。" });
  expect(plain(filesPlaceLook(en, { state: "here", readers: 1, mine: true }))).toEqual({ line: "A space only you can read." });
  // The persona's own Space (D141) isn't changed here.
  expect(plain(filesPlaceLook(zh, { state: "here", label: "Research", bound: true }))).toEqual({ line: "「Research」，和我的记忆放在一起。" });
});

test("before the first answer: the same question as under a file, open", () => {
  const p: MemFilesPlace = { state: "ask", choice: everyone };
  expect(plain(filesPlaceLook(zh, p))).toEqual({ line: "Nowledge Mem 会放进「Everyone」，10 人能看到。", act: "ask", ask: everyone });
  expect(plain(filesPlaceLook(en, p)).line).toBe("Nowledge Mem would put it in “Everyone”, seen by 10 people.");
  expect(zh.t("memfile.pick.personal")).toBe("只给我看");
  expect(zh.t("memfile.pick.shared", "Everyone")).toBe("放进「Everyone」");
});

test("the real state when the place isn't known, with a live retry, never a dead control", () => {
  expect(plain(filesPlaceLook(zh, { state: "reading" }))).toEqual({ line: "正在看 Nowledge Mem 的空间…" });
  expect(plain(filesPlaceLook(zh, { state: "unread", why: "signed_out" }))).toEqual({ line: "这会儿看不到：Nowledge Mem 要重新登录", act: "retry" });
  expect(plain(filesPlaceLook(en, { state: "unread", why: "unreachable" }))).toEqual({ line: "Can't tell right now: can't use Nowledge Mem", act: "retry" });
  expect(plain(filesPlaceLook(zh, { state: "none" }))).toEqual({ line: "Nowledge Mem 还没指定放哪个空间。", act: "retry" });
  expect(plain(filesPlaceLook(en, { state: "default" }))).toEqual({ line: "Nowledge Mem's own default place." });
});

test("a change sends one frame and says, in one line, that files already kept stay", () => {
  const sent: unknown[] = [];
  memKeepWire((f) => void sent.push(f), () => {});
  chooseFilesPlace("shared");
  chooseFilesPlace();
  expect(sent).toEqual([{ t: "mem_files_place", pick: "shared" }, { t: "mem_files_place" }]);
  expect(filesPlaceSaid(zh, "personal", everyone)).toBe("好，以后存的文件只给你看；已经存进去的留在原来的地方。");
  expect(filesPlaceSaid(zh, "shared", everyone)).toBe("好，以后存的文件放进「Everyone」；已经存进去的留在原来的地方。");
  expect(filesPlaceSaid(en, "shared", everyone)).toBe("Got it: files kept from now on go to “Everyone”; ones already kept stay where they are.");
});

test("the words, zh and en together, and on the Mac", () => {
  const mac = readFileSync(join(import.meta.dir, "../../desktop/internal/i18n/memfiles.go"), "utf8");
  const keys = Object.keys(memFilesWords.zh).filter((k) => k.startsWith("memfile.place") || k.startsWith("said.memplace"));
  expect(keys.length).toBe(13);
  for (const k of keys) {
    expect(memFilesWords.en[k], k).toBeDefined();
    expect(mac, `${k} zh`).toContain(JSON.stringify(memFilesWords.zh[k]!));
    expect(mac, `${k} en`).toContain(JSON.stringify(memFilesWords.en[k]!));
  }
});
