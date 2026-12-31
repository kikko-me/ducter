// D1285: 直接改 / a small edit in place, the part with no view.
import { expect, test } from "bun:test";
import { patchLines } from "@ducter/protocol";
import { clashed, editable, findAgain, keepEdits, linesIn, newText, onlyThis, readEdits, rowsAt, typed, typedOn, type LineEdit } from "../src/edits-kept.ts";

const rows = patchLines("@@ -1,3 +1,5 @@\n a\n-b\n+c\n+d\n+<<<<<<< HEAD\n e\n@@ -20,1 +22,2 @@\n y\n+z\n");
const at = (text: string) => rows.findIndex((r) => r.text === text && r.k !== "hunk");
const edit = (o: Partial<LineEdit> = {}): LineEdit => ({ id: "e1", path: "a.ts", from: 2, to: 2, was: "a\nb\n", before: "b", text: "c", ...o });

test("only lines that are in the file can be typed in, side by side, and never a conflict", () => {
  expect(editable(rows, at("a"), at("d"))).toEqual({ from: 1, to: 3, text: "a\nc\nd" });
  expect(editable(rows, at("b"), at("b"))).toBeUndefined();
  expect(editable(rows, at("<<<<<<< HEAD"), at("<<<<<<< HEAD"))).toBeUndefined();
  expect(editable(rows, at("e"), at("y"))).toBeUndefined();
});

test("where an edit stands: on its lines, or between two where it took lines out", () => {
  expect(rowsAt(rows, 2, 3)).toEqual({ rows: [at("c"), at("d")], after: at("d") });
  expect(rowsAt(rows, 3, 2)).toEqual({ after: at("c") });
  expect(rowsAt(rows, 90, 91)).toEqual({ after: -1 });
});

test("nothing left in the box takes the lines out; an empty line is a line", () => {
  expect(newText(edit({ text: "" }))).toBeNull();
  expect(newText(edit({ text: "\n" }))).toBe("\n");
  expect(typed(edit({ text: "b" }))).toBe(false);
  expect(linesIn("a\r\nb\r\n", 2, 2)).toBe("b");
  expect(linesIn("a\n", 2, 1)).toBeNull();
});

test("typed on while the save was on its way: it stays in the box, and stands on what was saved", () => {
  const same = edit({ saving: true });
  expect(typedOn(same, "c", { text: "a\nc\n", from: 2, to: 2 }, "e2")).toBe(false);
  const e = edit({ text: "c\nmore", moved: "elsewhere" });
  expect(typedOn(e, "c", { text: "new\na\nc\n", from: 3, to: 3 }, "e2")).toBe(true);
  // A save of its own from here, in the box it was typed in.
  expect(e).toMatchObject({ id: "e2", box: "e1", before: "c", text: "c\nmore", was: "new\na\nc\n", from: 3, to: 3 });
  expect(e.moved).toBeUndefined();
  expect(typed(e)).toBe(true);
  typedOn(e, "c\nmore", { text: "x", from: 1, to: 1 }, "e3");
  expect(e.id).toBe("e2");
});

test("both wrote on it: theirs goes in as an edit of its own, in the same box", () => {
  const e = edit();
  clashed(e, { text: "a\nX\n", from: 2, to: 2, now: "X", yours: "c" }, "e2");
  expect(e).toMatchObject({ id: "e2", box: "e1", clash: { now: "X", yours: "c", from: 2, to: 2 } });
  clashed(e, { text: "a\n", from: 2, to: 1 }, "e3");
  expect(e).toMatchObject({ id: "e3", box: "e1", clash: { now: null, yours: null } });
});

test("a file changed by their own hand only", () => {
  expect(onlyThis("a\nb\nc\n", 2, 2, "x\ny", "a\nx\ny\nc\n")).toBe(true);
  expect(onlyThis("a\nb\nc\n", 2, 2, null, "a\nc\n")).toBe(true);
  expect(onlyThis("a\nb\nc\n", 2, 2, "x", "a\nx\nC\n")).toBe(false);
});

test("after a restart the lines are found where they went, never guessed between two", () => {
  expect(findAgain("a\nb\n", edit())).toEqual({ from: 2, to: 2 });
  expect(findAgain("new\na\nb\n", edit())).toEqual({ from: 3, to: 3 });
  expect(findAgain("b\na\nb\n", edit())).toBeUndefined();
  expect(findAgain("a\nx\n", edit())).toBeUndefined();
});

test("what is typed is kept without the file, and nothing that looks like a key is", () => {
  let said: string | null = null;
  const kv = { getItem: () => said, setItem: (_: string, v: string) => void (said = v), removeItem: () => void (said = null) };
  keepEdits(new Map([["t1", [edit({ was: "WHOLE FILE" }), edit({ id: "e2", text: "b" })]], ["t2", [edit({ text: `key = "sk-ant-${"x".repeat(40)}"` })]]]), kv);
  expect(said).not.toContain("WHOLE FILE");
  const back = readEdits(kv);
  expect([...back.keys()]).toEqual(["t1"]);
  expect(back.get("t1")).toEqual([{ id: "e1", path: "a.ts", from: 2, to: 2, before: "b", text: "c", shut: true }]);
  keepEdits(new Map(), kv);
  expect(said).toBeNull();
  said = "{not json";
  expect(readEdits(kv).size).toBe(0);
});
