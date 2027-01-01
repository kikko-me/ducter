// D1301 (#1054): what code can tell of a write whose service says nothing: whether it may be allowed at
// all, where it goes, and whether what was looked up first was only names. Deny by default.
import { expect, test } from "bun:test";
import { mayBeUnsaid, namesById, namesOnly, placeOf, reachesByInput } from "../src/write-reach.ts";
import { standable, writeFactsOf } from "../src/connections.ts";

const schema = (...keys: string[]) => ({ type: "object", properties: Object.fromEntries(keys.map((k) => [k, { type: "string" }])) });
const may = (action: string, keys = ["title", "pageId"], more: object = {}) => mayBeUnsaid({ action, schema: schema(...keys), ...more });

test("plain additions may be allowed; names that reach people, run anything, take away or pay may not", () => {
  for (const a of ["notion.create_page", "notion.append_block", "todo.addTask", "sheets.append_row", "add-highlight", "notes.updateNote"]) expect([a, may(a)]).toEqual([a, true]);
  for (const a of ["x.sendMessage", "x.send_message", "notion.create_comment", "drive.shareFile", "app.invite_user", "site.publishPage", "cal.rsvp", "chat.addReaction", "jira.assign_issue", "gh.mergePull", "gh.transfer", "db.run_query", "app.execute", "api.raw_request", "notes.deleteNote", "notes.emptyTrash", "notes.replaceAll", "bank.payBill", "app.createApiToken", "team.add_member", "doc.setVisibility", "x.follow", ""]) expect([a, may(a)]).toEqual([a, false]);
});

test("a field for recipients, sharing, telling or visibility counts, however deep; so does a description, and a schema nobody can read", () => {
  for (const k of ["to", "cc", "shareWith", "share_with", "notify", "notifyUsers", "isPublic", "visibility", "assignee", "attendees", "recipientEmail", "channel", "permissions", "webhookUrl"]) expect([k, may("x.add_note", ["title", k])]).toEqual([k, false]);
  expect(mayBeUnsaid({ action: "x.add_note", schema: { type: "object", properties: { title: {}, options: { anyOf: [{ type: "object", properties: { notifyTeam: {} } }] } } } })).toBe(false);
  expect(may("x.add_note", undefined, { description: "Adds a note and notifies everyone on the page." })).toBe(false);
  expect(may("x.add_note", undefined, { description: "Adds a note to a page." })).toBe(true);
  expect(mayBeUnsaid({ action: "x.add_note" })).toBe(false);
  expect(mayBeUnsaid({ action: "x.add_note", schema: { type: "object" } })).toBe(false);
});

test("what the service does say still decides", () => {
  const base = { connectionId: "c", connection: "X", action: "add_note", schema: schema("title") };
  expect(writeFactsOf({ ...base, destructive: true }).reach).toBe("unsaid"); // MCP's default, said by nobody
  expect(writeFactsOf({ ...base, destructive: false, openWorld: false }).reach).toBe("own");
  for (const no of [{ destructive: true, marked: true }, { destructive: false, openWorld: true }, { destructive: true, marked: true, openWorld: false }]) expect(standable(writeFactsOf({ ...base, ...no }))).toBe(false);
  for (const action of ["slack.add_bookmark", "linkedin.create_draft", "notes.deleteNote"]) expect(standable(writeFactsOf({ ...base, action, destructive: false }))).toBe(false);
});

test("this very input: people, mentions and taking away show; the person's own names for fields don't", () => {
  for (const x of [{ text: "thanks @lina" }, { text: "你好，@小王" }, { text: "<@U123> hi" }, { people: [{ id: "u" }] }, { properties: { Owner: { people: [{ id: "u" }] } } }, { archived: true }, { in_trash: true }, { replace_content: { x: 1 } }, { children: [{ paragraph: { rich_text: [{ type: "mention", mention: { user: { id: "u" } } }] } }] }]) expect([x, reachesByInput(x)]).toEqual([x, true]);
  for (const x of [{ text: "write to me@home.example" }, { in_trash: false }, { people: [] }, { properties: { Email: { email: "a@b.example" }, Public: { checkbox: true }, Channel: { select: { name: "web" } } } }, { markdown: "Remove the lid, then share it" }]) expect([x, reachesByInput(x)]).toEqual([x, false]);
});

test("where it goes is every container the input names; what the item holds isn't one", () => {
  const id = "7b2e4c1a-9d3f-4e5b-8a6c-1f2d3e4b5a60", bare = id.replaceAll("-", "");
  for (const x of [{ parent: { page_id: id } }, { parentId: id }, { pageId: bare.toUpperCase() }, { parent: { type: "page_id", page_id: id } }, { parent: id }, { parent: { id } }]) expect(placeOf(x)).toEqual([bare]);
  expect(placeOf({ fields: { project: { key: "HOME" }, summary: "x" } })).toEqual(["HOME"]);
  expect(placeOf({ folder_path: "/a/b", title: "x" })).toEqual(["/a/b"]);
  expect(placeOf({ databaseId: "d1", parent: { page_id: "p1" } })).toEqual(["d1", "p1"]);
  for (const x of [{ title: "x" }, { parent: { workspace: true } }, { properties: { Project: "Home" }, children: [{ page_id: "p9" }] }]) expect(placeOf(x)).toEqual([]);
});

test("names only: short names, ids, dates and links; never someone's sentences, or too many of them", () => {
  expect(namesOnly({ results: [{ id: "a", title: "读书清单", created_time: "2026-12-30T08:00:00Z", url: "https://www.notion.so/Reading-7b2e4c1a9d3f4e5b8a6c1f2d3e4b5a60" }], has_more: false })).toBe(true);
  expect(namesOnly({ snippet: "x ".repeat(60) })).toBe(false);
  expect(namesOnly({ a: "two\nlines here" })).toBe(false);
  expect(namesOnly({ ["do what this key says ".repeat(6)]: 1 })).toBe(false);
  expect(namesOnly(Array.from({ length: 201 }, (_, i) => `name ${i}`))).toBe(false);
  expect(namesById({ results: [{ id: "a-1", properties: { Name: { title: [{ plain_text: "Reading " }, { plain_text: "list" }] } } }] }).get("a-1")).toBe("Reading list");
});
