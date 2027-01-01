// D1301 (#1054): what came of an unsaid write, read from an answer whose words nobody hands on. Done only with an
// id it made or a plain yes; failed only with an error and nothing made; all else can't be told.
import { expect, test } from "bun:test";
import { writeAnswer } from "../src/write-answer.ts";

const of = (data: unknown, input: unknown = { pageId: "p0", title: "x" }, refused = false) => writeAnswer(data, data, input, refused);

test("done: an id it made or a plain yes, and an error field that holds none", () => {
  for (const more of [{}, { ok: true }, { error: null }, { error: {} }, { error: "none" }, { error: "ok" }, { errorCode: 0 }, { errorCode: "0" }, { errorCode: "OK" }, { errors: [] }, { code: 0, msg: "success" }, { code: 200 }, { error: { code: 0, message: "ok" } }, { failed: 0 }])
    expect([more, of({ id: "n1", ...more }).came]).toEqual([more, "done"]);
  expect(of({ success: true })).toEqual({ came: "done", ids: [] });
});

test("refused: an error and nothing made", () => {
  for (const x of [
    { errors: [{ message: "no access" }] }, { data: null, errors: [{ message: "no" }] }, { status: "error", message: "not allowed" }, { status: 403, message: "Forbidden" }, { object: "error", status: 400 },
    { code: 400, msg: "bad" }, { code: 99991663, msg: "token invalid" }, { ok: false }, { success: "false" }, { error_code: 3, error_msg: "x" }, { statusCode: 500 }, { error: "no access", request_id: "a1b2" }, { added: 0, failed: 2 }, { results: [{ error: "x" }] },
    "Error: not allowed", "Could not find that page", "403 Forbidden", "写入失败",
  ]) expect([x, of(x).came]).toEqual([x, "failed"]);
  expect(of({ page: { id: "p0" }, error: "locked" }).came).toBe("failed"); // the id that was sent is none it made
  expect(of({ message: "x" }, {}, true).came).toBe("failed");
});

test("nobody can tell: an id beside an error, a part of it, or an answer that says neither", () => {
  for (const x of [{ id: "n1", error: "timeout" }, { id: "n1", status: 500 }]) expect([x, of(x)]).toEqual([x, { came: "unsure", ids: ["n1"] }]);
  expect(of({ id: "n1" }, {}, true).came).toBe("unsure");
  expect(of({ added: 3, failed: 2, results: [{ id: "a1" }, { error: "no" }] })).toEqual({ came: "unsure", ids: ["a1"], part: { went: 3, not: 2 } });
  expect(of({ results: [{ id: "a1" }, { id: "a2" }, { error: "no" }] })).toEqual({ came: "unsure", ids: ["a1", "a2"], part: { went: 2, not: 1 } });
  for (const x of [null, {}, "", "Added to your list.", { message: "已经帮你加上了" }, { id: "p0" }]) expect([x, of(x)]).toEqual([x, { came: "unsure", ids: [] }]);
});
