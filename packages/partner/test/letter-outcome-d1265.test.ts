// D1265: what became of a letter is read from Mem's structured answer alone (`letterOutcome`): sent when it names
// this operation as taken, refused by Mem's own code that nothing was taken, else unknown. Never from an exit
// code or the words and numbers of an error. The last test runs the client on a stand-in CLI: one call each.
import { expect, test } from "bun:test";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createNmemBridge, letterOutcome } from "../src/bridge.ts";

const J = JSON.stringify;
const UNKNOWN: [string, number, string, string, string?][] = [
  ["a timeout whose words hold 403", 1, "", "Error: request timed out after 14031 ms"],
  ["a connection closed, port 44013 holds 401", 1, "", "Error: connection to 10.0.0.2:44013 closed before a response was received"],
  ["a relay's 502 that says refused", 1, "", "Error: HTTP 502 Bad Gateway: upstream connection refused after request was forwarded"],
  ["a relay's 502 that says expired", 1, "", "Error: HTTP 502: upstream session expired while reading the response"],
  ["a proxy's 404", 1, "", "Error: HTTP 404 Not Found from proxy"],
  ["a relay's JSON whose request id holds 403", 1, J({ error: "bad_gateway", request_id: "7a14030f-11" }), ""],
  ["Mem says it doesn't know", 1, J({ error: "x", outcome_unknown: true, request_id: "a403" }), ""],
  ["Mem can't take it now", 1, J({ upstream: { error_code: "cloud_mailbox_busy", http_status: 503, retryable: true, outcome_unknown: false } }), ""],
  ["a 500 that says nothing went", 1, J({ error_code: "internal", http_status: 500, outcome_unknown: false }), ""],
  ["a refusal in doubt", 1, J({ error_code: "mailbox_message_unavailable", http_status: 404, outcome_unknown: true }), ""],
  ["a gateway's timeout that says nothing went", 1, J({ error_code: "gateway_timeout", http_status: 408, outcome_unknown: false }), ""],
  ["a bad gateway with no status that says nothing went", 1, J({ error_code: "bad_gateway", outcome_unknown: false }), ""],
  ["a code Mem has never been seen to give", 1, J({ error_code: "unknown_contact", http_status: 404, outcome_unknown: false }), ""],
  ["one of Mem's refusals without its word that nothing went", 1, J({ error_code: "cloud_agent_original_authority_denied", http_status: 403 }), ""],
  ["an exit code of 2", 2, "", "error: unexpected argument '--x' found"],
  ["nothing at all", 0, "", ""],
  ["an empty object", 0, "{}", ""],
  ["pending", 0, J({ operation: "op1", message: "m1", state: "pending" }), ""],
  ["taken, but unknown", 0, J({ operation: "op1", message: "m1", status: "delivered", outcome_unknown: true }), ""],
  ["no word for its state", 0, J({ operation: "op1", message: "m1" }), ""],
  ["a word like one of Mem's", 0, J({ operation: "op1", message: "m1", state: "sent_to_queue" }), ""],
  ["taken, with no operation", 0, J({ message: "m1", status: "delivered" }), ""],
  ["taken, with no message", 0, J({ operation: "op1", status: "delivered" }), ""],
  ["taken, and an error", 0, J({ operation: "op1", message: "m1", status: "delivered", error_code: "x" }), ""],
  ["taken, but the command failed", 1, J({ operation: "op1", message: "m1", status: "delivered" }), ""],
  ["another operation", 0, J({ operation: "op1", message: "m1", status: "delivered" }), "", "rq-1"],
  ["an original kept under the same id", 1, J({ error_code: "mailbox_request_conflict", state: "outcome_unknown", request_id: "rq-1" }), "", "rq-1"],
];
test("anything else is unknown", () => {
  for (const [name, code, out, err, op] of UNKNOWN) expect({ name, is: letterOutcome({ code, out, err }, op).is }).toEqual({ name, is: "unknown" });
  expect(letterOutcome({ code: 1, out: J({ error: "bad_gateway", request_id: "7a14030f-11" }), err: "" })).toEqual({ is: "unknown" }); // the HTTP call's id is no original
});
test("sent and refused, in Mem's own shapes", () => {
  expect(letterOutcome({ code: 0, out: J({ message: "m1", status: "delivered", operation: "bo1:x" }), err: "" })).toEqual({ is: "sent", operation: "bo1:x", messageId: "m1" });
  expect(letterOutcome({ code: 0, out: J({ kind: "sent", result: { request_id: "rq-1", message_id: "m1" }, message: "m1", operation: "rq-1" }), err: "" }, "rq-1")).toEqual({ is: "sent", operation: "rq-1", messageId: "m1" });
  expect(letterOutcome({ code: 1, out: J({ upstream: { error_code: "cloud_agent_original_selection_unavailable", outcome_unknown: false, http_status: 409 } }), err: "" })).toEqual({ is: "refused", code: "cloud_agent_original_selection_unavailable" });
  expect(letterOutcome({ code: 1, out: J({ error_code: "mailbox_message_unavailable", http_status: 404, retryable: false }), err: "" })).toMatchObject({ is: "refused" });
});
test("the client asks once, and says unknown", async () => {
  for (const [name, code, out, err] of UNKNOWN.filter((x) => !x[4])) {
    const d = mkdtempSync(join(tmpdir(), "ducter-letter-outcome-"));
    writeFileSync(join(d, "o"), out), writeFileSync(join(d, "e"), err), writeFileSync(join(d, "n"), "");
    const bin = join(d, "nmem");
    writeFileSync(bin, `#!/bin/sh\ncase "$*" in *send*--to*) cat >/dev/null; echo x >> ${d}/n; cat ${d}/o; cat ${d}/e >&2; exit ${code};; *--version*) echo "nmem 0.10.134";; *--help*) echo "";; *) echo '{}';; esac\n`);
    chmodSync(bin, 0o755);
    const b = createNmemBridge({ context: "ctx", bin, env: { PATH: "/usr/bin:/bin", HOME: d }, retryDelaysMs: [1, 1] });
    const r = await b.send!("ct-x", "hello", undefined, "rq-1");
    expect({ name, ok: r.ok, reason: r.ok ? "" : r.reason, calls: readFileSync(join(d, "n"), "utf8").length / 2 }).toEqual({ name, ok: false, reason: "unavailable", calls: 1 });
  }
}, 20_000);
