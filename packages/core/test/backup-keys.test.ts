// D1212 (design/backup.md "Keys"): one file for each passphrase, in more than one copy, added and never written over.
import { expect, test } from "bun:test";
import { idOf, keyName, keysIn, makeLock, newMaster, openAny, packKey, readKeyFile, settleWays, tagOf, wordsOf } from "../src/backup-keys.ts";
import type { PieceStore } from "../src/backup-pieces.ts";
import { StoreError } from "../src/backup-store.ts";

const [OLD, NEW] = ["ABCD-EFGH-JKMN-PQRS", "WXYZ-2345-6789-ABCD"];
const master = newMaster();
const id = idOf(master);
const [one, two] = [makeLock(master, OLD, 1), makeLock(master, NEW, 2)];
function memory() {
  const all = new Map<string, Uint8Array>();
  const shut = new Set<string>();
  const did: string[] = [];
  const store: PieceStore = {
    get: async (n) => {
      if (shut.has(n)) throw Object.assign(new StoreError("unreachable", "made up"), { one: true });
      return all.get(n);
    },
    put: async (n, b) => void (did.push(`put ${n}`), all.set(n, b)),
    del: async (n) => void (did.push(`del ${n}`), all.delete(n)),
    list: async (p) => [...all].filter(([n]) => n.startsWith(p)).map(([name, b]) => ({ name, at: 0, size: b.length })),
  };
  const opens = async (words: string) => Boolean(openAny((await keysIn(store)).files, words).master?.equals(master));
  return { all, shut, did, store, opens };
}

test("a passphrase opens the key; a file that was changed anywhere is no key file, and that can be told from a wrong passphrase", () => {
  const file = packKey(id, one);
  const open = (b: Uint8Array, words: string) => openAny([readKeyFile(b) ?? []].flat(), words).master;
  expect(open(file, "abcd efgh jkmn pqrs")).toEqual(master);
  expect(open(file, "ABCD-EFGH-JKMN-PQRT")).toBeUndefined();
  const text = file.toString();
  for (const bad of ["", "{}", text.slice(0, 100), text.replace(one.salt.slice(0, 6), "AAAAAA"), text.replace('"n":1', '"n":2')]) expect(readKeyFile(Buffer.from(bad))).toBeUndefined();
  expect(wordsOf(id)).toMatch(/^[a-z]+-[a-z]+-[a-z]+$/);
  expect(wordsOf(id)).not.toBe(wordsOf(idOf(newMaster())));
});

test("a new passphrase: both open it until the new one is there, and one nobody can read costs nothing", async () => {
  const m = memory();
  await settleWays(m.store, master, { lock: one });
  expect(m.all.size).toBe(2);
  await settleWays(m.store, master, { lock: one, fresh: two });
  expect([await m.opens(OLD), await m.opens(NEW)]).toEqual([true, true]);
  // The place takes nothing now: the old one stays, and there is no good night.
  for (const n of [...m.all.keys()]) if (n.includes(tagOf(two))) m.all.delete(n);
  const { put } = m.store;
  m.store.put = async () => {
    throw new StoreError("full", "made up");
  };
  await expect(settleWays(m.store, master, { lock: two, retired: [tagOf(one)] }, () => true)).rejects.toThrow();
  expect(await m.opens(OLD)).toBe(true);
  // It says yes and keeps nothing: the same.
  m.store.put = async () => {};
  await expect(settleWays(m.store, master, { lock: two, retired: [tagOf(one)] }, () => true)).rejects.toThrow();
  expect(await m.opens(OLD)).toBe(true);
  m.store.put = put;
  m.did.length = 0;
  await settleWays(m.store, master, { lock: two, retired: [tagOf(one)] }, () => true);
  expect([await m.opens(OLD), await m.opens(NEW)]).toEqual([false, true]);
  expect(m.did.map((x) => x.slice(0, 3))).toEqual(["put", "put", "del", "del"]);
});

test("empty, damaged, shut or another's: good ones go beside them, and nothing that is there is written over", async () => {
  const m = memory();
  const other = newMaster();
  m.all.set("key (1).json", packKey(idOf(other), makeLock(other, NEW, 9)));
  await settleWays(m.store, master, { lock: one });
  const [a, b] = [keyName(id, one, 1), keyName(id, one, 2)];
  m.all.set(a, new Uint8Array());
  m.shut.add(b);
  const before = new Map(m.all);
  await settleWays(m.store, master, { lock: one });
  for (const [n, x] of before) expect(m.all.get(n)).toBe(x);
  expect(m.all.size).toBe(before.size + 2);
  expect(await m.opens(OLD)).toBe(true);
  for (let i = 0; i < 12; i++) {
    for (const n of m.all.keys()) if (n.startsWith("key-")) m.all.set(n, new Uint8Array());
    await settleWays(m.store, master, { lock: one });
    expect(await m.opens(OLD)).toBe(true);
  }
});

test("a lock this home doesn't know stays, whatever its number: only what the person replaced goes, also under another's name", async () => {
  const m = memory();
  for (const l of [one, two]) await settleWays(m.store, master, { lock: l });
  for (const lock of [one, two]) {
    expect((await settleWays(m.store, master, { lock }, () => true)).opens).toBe(false);
    expect([await m.opens(OLD), await m.opens(NEW)]).toEqual([true, true]);
  }
  m.all.set(keyName(id, two, 3), packKey(id, one)); // somebody gave it that name
  expect((await settleWays(m.store, master, { lock: two, retired: [tagOf(one)] }, () => true)).opens).toBe(false);
  expect([await m.opens(OLD), await m.opens(NEW)]).toEqual([false, true]);
});

test("the key and its lock are one: a lock of another key locks nothing, and changes nothing there", async () => {
  const m = memory();
  await settleWays(m.store, master, { lock: one });
  m.did.length = 0;
  await expect(settleWays(m.store, newMaster(), { lock: one })).rejects.toThrow("another key");
  await expect(settleWays(m.store, master, { lock: one, fresh: makeLock(newMaster(), NEW, 2) })).rejects.toThrow("another key");
  expect(m.did).toEqual([]);
});

test("what was replaced goes once the person's is read back; where that can't be, it says that one still opens", async () => {
  const m = memory();
  const three = makeLock(master, "2345-6789-ABCD-EFGH", 3);
  const ways = { lock: three, retired: [tagOf(one), tagOf(two)] };
  for (const l of [one, two]) await settleWays(m.store, master, { lock: l });
  expect((await settleWays(m.store, master, ways)).opens).toBe(true);
  expect([await m.opens(OLD), await m.opens(NEW)]).toEqual([true, true]);
  expect((await settleWays(m.store, master, ways, () => false)).opens).toBe(true); // not yet
  const { del } = m.store;
  m.store.del = async () => Promise.reject(new StoreError("locked", "made up"));
  expect((await settleWays(m.store, master, ways, () => true)).opens).toBe(true);
  m.store.del = del;
  expect((await settleWays(m.store, master, ways, () => true)).opens).toBe(false);
  expect([await m.opens(OLD), await m.opens(NEW), await m.opens("2345-6789-ABCD-EFGH")]).toEqual([false, false, true]);
});

test("a replaced passphrase's file that can't be read isn't deleted for that: whoever looks again hears that it couldn't be, and until it goes it is said", async () => {
  for (const how of ["shut", "half"] as const) {
    const m = memory();
    for (const l of [one, two]) await settleWays(m.store, master, { lock: l });
    const old = [...m.all.keys()].filter((n) => n.includes(tagOf(one)));
    const { get } = m.store;
    m.store.get = async (n) => (!old.includes(n) ? get(n) : how === "shut" ? Promise.reject(Object.assign(new StoreError("unreachable", "made up"), { one: true as const })) : (await get(n))?.subarray(0, 9));
    const ways = { lock: two, retired: [tagOf(one)] };
    const heard: [string, boolean][] = [];
    expect((await settleWays(m.store, master, ways, (n, unread) => (heard.push([n, unread]), !unread))).opens).toBe(true);
    expect(heard).toEqual(old.map((n) => [n, true]));
    expect(old.every((n) => m.all.has(n))).toBe(true);
    m.store.get = get;
    expect((await settleWays(m.store, master, ways, (_, unread) => !unread)).opens).toBe(false);
    expect(old.some((n) => m.all.has(n))).toBe(false);
  }
});

test("another's way whose files are spoilt is made again from what this home saw of it; one that was taken out never", async () => {
  const m = memory();
  for (const l of [one, two]) await settleWays(m.store, master, { lock: l });
  const { others } = await settleWays(m.store, master, { lock: one });
  for (const n of m.all.keys()) m.all.set(n, new Uint8Array());
  expect((await settleWays(m.store, master, { lock: one, others })).others).toEqual([two]);
  expect([await m.opens(OLD), await m.opens(NEW)]).toEqual([true, true]);
  for (const n of [...m.all.keys()].filter((x) => x.includes(tagOf(two)))) m.all.delete(n);
  await settleWays(m.store, master, { lock: one, others });
  expect([await m.opens(OLD), await m.opens(NEW)]).toEqual([true, false]);
});

test("one more try reads none of the files that earlier ones left, however many there are", async () => {
  const m = memory();
  const left = Array.from({ length: 6 }, (_, i) => makeLock(master, NEW, 3 + i));
  for (const l of left) m.all.set(keyName(id, l, 1), packKey(id, l));
  const read: string[] = [];
  const { get } = m.store;
  m.store.get = (n) => (read.push(n), get(n));
  expect((await settleWays(m.store, master, { lock: one, fresh: two, retired: left.map(tagOf) })).opens).toBe(true);
  expect(read.filter((n) => left.some((l) => n.includes(tagOf(l))))).toEqual([]);
});
