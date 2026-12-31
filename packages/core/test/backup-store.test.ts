// D1212 (design/backup.md "The store"): the two places a backup's pieces go, a folder and a bucket of our own fake S3.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Bucket, bucketAt, bucketStore, findBucket, folderStore, sign, StoreError, sweepFolder } from "../src/backup-store.ts";
import { fakeS3, type FakeS3 } from "./fake-s3.ts";

let dir: string;
const fakes: FakeS3[] = [];
const fake = (o?: Parameters<typeof fakeS3>[0]) => ((f) => (fakes.push(f), f))(fakeS3(o));
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), "ducter-store-"))));
afterEach(() => {
  for (const f of fakes.splice(0)) f.stop();
  rmSync(dir, { recursive: true, force: true });
});
const KEY = { id: "made-up-id", secret: "made-up-secret" };
const at = (f: FakeS3, more: Partial<Bucket> = {}): Bucket => ({ endpoint: f.url, bucket: "bk", region: "auto", prefix: "ducter-backup/", ...more });
const quick = { timeoutMs: 500, tries: 3, waitMs: 5 };
const why = (p: Promise<unknown>) => p.then(() => "fine", (e) => (e instanceof StoreError ? e.why : `not ours: ${e}`));

test("the signature is AWS's own published one", () => {
  // docs.aws.amazon.com, "Signature Calculations for the Authorization Header": GET Bucket (List Objects).
  const url = new URL("https://examplebucket.s3.amazonaws.com/?max-keys=2&prefix=J");
  const hash = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
  expect(sign({ method: "GET", url, hash, date: "20130524T000000Z", region: "us-east-1", id: ["AKIA", "IOSFODNN7EXAMPLE"].join(""), secret: ["wJalrXUtnFEMI", "K7MDENG", "bPxRfiCYEXAMPLEKEY"].join("/") })).toEndWith("Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7");
});

test("put, get, list and delete, in a folder and in a bucket, many pages of it", async () => {
  mkdirSync(join(dir, "ours"));
  for (const s of [folderStore(join(dir, "ours")), bucketStore(at(fake({ page: 7 })), KEY, quick)]) {
    expect(await s.list("p/")).toEqual([]);
    expect(await s.get("p/none")).toBeUndefined();
    const names = Array.from({ length: 30 }, (_, i) => `p/${i.toString(16).padStart(4, "0")}`);
    for (const n of names) await s.put(n, Buffer.from(n));
    await s.put("m/00000001-a", Buffer.from("中文 & <x>"));
    await s.put("m/00000001-a", Buffer.from("again"));
    const list = await s.list("p/");
    expect(list.map((x) => x.name).sort()).toEqual(names);
    expect(new Set(list.map((x) => x.size))).toEqual(new Set([names[0]!.length]));
    expect(Math.abs(list[0]!.at - Date.now())).toBeLessThan(60_000);
    expect((await s.list("m/")).map((x) => x.name)).toEqual(["m/00000001-a"]);
    expect(Buffer.from((await s.get("m/00000001-a"))!).toString()).toBe("again");
    await s.del(names[0]!);
    await s.del(names[0]!);
    expect(await s.get(names[0]!)).toBeUndefined();
  }
});

test("a store that wants the bucket in the host, or another region, is found by its own word", async () => {
  const hosted = fake({ hosted: true });
  const url = hosted.url.replace("127.0.0.1", "localhost"); // bk.localhost comes here too
  const found = await findBucket({ endpoint: url, bucket: "bk", region: "auto" }, KEY, quick);
  expect(found.hosted).toBe(true);
  const s = bucketStore({ ...found, prefix: "x/" }, KEY, quick);
  await s.put("p/1", Buffer.from("here"));
  expect([...hosted.all.keys()]).toEqual(["x/p/1"]);
  expect((await s.list("p/")).length).toBe(1);
  expect(await findBucket({ endpoint: fake({ region: "eu-made-1" }).url, bucket: "bk", region: "us-east-1" }, KEY, quick)).toMatchObject({ region: "eu-made-1" });
});

test("a region: taken from whatever the store says, and asked for only when it says none; never called a missing bucket", async () => {
  const look = (f: FakeS3, region = "us-east-1") => findBucket({ endpoint: f.url, bucket: "bk", region }, KEY, quick);
  expect(await why(look(fake({ region: "eu-made-1", mute: true })))).toBe("region");
  expect(await look(fake({ region: "eu-made-1", mute: true }), "eu-made-1")).toMatchObject({ region: "eu-made-1" });
  const f = fake({ region: "eu-made-1", mute: true });
  f.refuse = (m) => (f.count[m] === 1 ? [400, "AuthorizationHeaderMalformed</Code><Message>The region 'us-east-1' is wrong; expecting 'eu-made-1'</Message><Code>"] : undefined);
  expect(await look(f)).toMatchObject({ region: "eu-made-1" });
  // Its own word, followed, and still no: said once, not for ever.
  const round = fake();
  round.refuse = () => [301, "PermanentRedirect</Code><Region>eu-made-1</Region><Code>"];
  expect(await why(look(round))).toBe("region");
  expect(round.count.GET).toBeLessThan(5);
  expect(await why(findBucket({ endpoint: fake({ region: "eu-made-1", mute: true }).url, bucket: "other", region: "us-east-1" }, KEY, quick))).toBe("no_bucket");
});

test("at a store whose address has the region in it, another region is another address", async () => {
  const asked: string[] = [];
  const real = globalThis.fetch;
  // Amazon's own two refusals: a redirect that names an address, and a header.
  globalThis.fetch = (async (u: URL) => {
    asked.push(u.host);
    if (u.host.includes("us-made-2")) return new Response("<ListBucketResult></ListBucketResult>");
    return u.host === "s3.amazonaws.com" ? new Response("<Error><Code>PermanentRedirect</Code><Endpoint>bk.s3.us-made-2.amazonaws.com</Endpoint></Error>", { status: 301 }) : new Response("", { status: 301, headers: { "x-amz-bucket-region": "us-made-2" } });
  }) as unknown as typeof fetch;
  try {
    for (const host of ["s3.amazonaws.com", "s3.eu-made-1.amazonaws.com", "s3.dualstack.eu-made-1.amazonaws.com", "s3.eu-made-1.backblazeb2.com"]) {
      const b = await findBucket(bucketAt({ address: host, bucket: "bk" })!, KEY, quick);
      expect([b.region, new URL(b.endpoint).host]).toEqual(["us-made-2", host.includes("eu-made-1") ? host.replace("eu-made-1", "us-made-2") : "s3.us-made-2.amazonaws.com"]);
    }
  } finally {
    globalThis.fetch = real;
  }
  expect(asked).toHaveLength(8);
});

test("what the person pastes: the address with the bucket in it, without https, and each store's region", () => {
  const b = (address: string, bucket = "my-backups", region?: string) => bucketAt({ address, bucket, ...(region ? { region } : {}) });
  expect(b("https://abc123.r2.cloudflarestorage.com/my-backups")).toEqual({ endpoint: "https://abc123.r2.cloudflarestorage.com", bucket: "my-backups", region: "auto" });
  expect(b("abc123.eu.r2.cloudflarestorage.com ")).toMatchObject({ endpoint: "https://abc123.eu.r2.cloudflarestorage.com", region: "auto" });
  expect(b("https://my-backups.oss-cn-hangzhou.aliyuncs.com")).toEqual({ endpoint: "https://oss-cn-hangzhou.aliyuncs.com", bucket: "my-backups", region: "cn-hangzhou", hosted: true });
  expect(b("cos.ap-guangzhou.myqcloud.com", "made-up-1250000000")).toMatchObject({ region: "ap-guangzhou", hosted: true });
  expect(b("s3.us-west-004.backblazeb2.com")).toMatchObject({ region: "us-west-004" });
  expect(b("https://s3.eu-central-1.amazonaws.com")).toMatchObject({ region: "eu-central-1" });
  expect(b("http://192.168.1.9:9000")).toMatchObject({ endpoint: "http://192.168.1.9:9000", region: "us-east-1" });
  expect(b("http://nas.example:9000", "my-backups", "home-1")).toMatchObject({ region: "home-1" });
  for (const [a, k] of [["not an address", "bk1"], ["https://x.example/another/path", "bk1"], ["https://u:p@x.example", "bk1"], ["https://x.example", "no spaces here"], ["https://x.example", ""]]) expect(b(a!, k!)).toBeUndefined();
});

test("a NAS at home without a certificate: its bare address is enough, and nobody else's is ever asked over http", async () => {
  const f = fake({ region: "us-east-1" });
  const bare = f.url.replace("http://", "");
  expect(await findBucket(bucketAt({ address: bare, bucket: "bk" })!, KEY, quick)).toEqual({ endpoint: f.url, bucket: "bk", region: "us-east-1" });
  expect(await why(findBucket(bucketAt({ address: bare, bucket: "bk" })!, { ...KEY, secret: "wrong" }, quick))).toBe("key_refused"); // its own word, not "can't be reached"
  expect(await why(findBucket(bucketAt({ address: `https://${bare}`, bucket: "bk" })!, KEY, quick))).toBe("unreachable"); // as it was said
  f.stop();
  expect(await why(findBucket(bucketAt({ address: bare, bucket: "bk" })!, KEY, quick))).toBe("unreachable");
  const home = (address: string) => bucketAt({ address, bucket: "bk" })?.bare === true;
  for (const a of ["192.168.1.5:9000", "10.0.0.2", "172.20.1.1", "100.100.1.1:9000", "nas.local:9000", "nas:9000", "[fd00::1]:9000"]) expect([a, home(a)]).toEqual([a, true]);
  for (const a of ["s3.example.com", "172.40.1.1", "192.169.1.1", "8.8.8.8:9000", "https://nas.local", "http://nas.local", "nas.local.example.com"]) expect([a, home(a)]).toEqual([a, false]);
});

test("every refusal says why", async () => {
  const f = fake();
  const s = bucketStore(at(f), KEY, quick);
  const says = async (status: number, code: string) => ((f.refuse = () => [status, code]), await why(s.put("p/1", new Uint8Array(3))));
  expect(await says(403, "SignatureDoesNotMatch")).toBe("key_refused");
  expect(await says(403, "InvalidAccessKeyId")).toBe("key_refused");
  // A key that is known: it can't get in, or gets in and may not write.
  expect(await says(403, "AccessDenied")).toBe("read_only");
  expect([await why(s.list("m/")), await why(s.get("p/1")), await why(s.del("p/1"))]).toEqual(["no_access", "no_access", "no_access"]);
  expect(await says(403, "RequestTimeTooSkewed")).toBe("clock");
  expect(await says(404, "NoSuchBucket")).toBe("no_bucket");
  expect(await says(507, "XMinioStorageFull")).toBe("full");
  expect(await says(403, "QuotaExceeded")).toBe("full");
  expect(await says(409, "ObjectLockedByBucketPolicy")).toBe("locked");
  expect(await says(400, "Whatever")).toBe("failed");
  expect(await says(503, "SlowDown")).toBe("unreachable");
  f.refuse = undefined;
  expect(await why(bucketStore(at(f, { bucket: "other" }), KEY, quick).list("m/"))).toBe("no_bucket");
  expect(await why(bucketStore(at(f), { ...KEY, secret: "wrong" }, quick).get("key.json"))).toBe("key_refused");
  expect(await why(bucketStore(at(f, { endpoint: "http://127.0.0.1:9" }), KEY, quick).get("key.json"))).toBe("unreachable");
  // A sign-in page in the way (a hotel's network) is no empty bucket.
  const page = Bun.serve({ port: 0, fetch: () => new Response("<html>Welcome</html>") });
  expect(await why(bucketStore(at(f, { endpoint: `http://127.0.0.1:${page.port}` }), KEY, quick).list("m/"))).toBe("unreachable");
  page.stop(true);
});

test("as strict as Amazon's and Cloudflare's own pages: the signature by another hand, its regions, one write a second, what a key's length is called", async () => {
  // Bun's own client is taken too, so it isn't our signature that the fake was made for.
  const plain = fake({ region: "eu-made-1" });
  const theirs = new Bun.S3Client({ endpoint: plain.url, bucket: "bk", region: "eu-made-1", accessKeyId: KEY.id, secretAccessKey: KEY.secret });
  await theirs.write("p/a b+c(1)*'é.txt", "hello");
  const ours = bucketStore({ ...at(plain), region: "eu-made-1", prefix: "p/" }, KEY, quick);
  expect(Buffer.from((await ours.get("a b+c(1)*'é.txt"))!).toString()).toBe("hello");
  await ours.put("x y/~+=&.bin", new Uint8Array([1, 2]));
  expect(new Uint8Array(await theirs.file("p/x y/~+=&.bin").arrayBuffer())).toEqual(new Uint8Array([1, 2]));
  expect((await ours.list("")).map((x) => x.name).sort()).toEqual(["a b+c(1)*'é.txt", "x y/~+=&.bin"]);

  const r2 = fake({ r2: true });
  const s = bucketStore({ ...at(r2), region: "auto" }, KEY, { ...quick, tries: 6, waitMs: 700 });
  await s.put("place.json", new Uint8Array(3));
  await s.put("place.json", new Uint8Array(4)); // too soon after the first: asked again
  expect(r2.count.PUT).toBeGreaterThan(2);
  expect((await s.get("place.json"))!.length).toBe(4);
  expect(await why(bucketStore({ ...at(r2), region: "made-up" }, KEY, quick).list(""))).toBe("region");
  const says = async (status: number, code: string, more = "") => ((r2.refuse = () => [status, `${code}</Code><Message>${more}</Message><Code>`]), await why(bucketStore({ ...at(r2), region: "auto" }, KEY, quick).get("x")));
  expect(await says(400, "InvalidArgument", "Credential access key has length 11, should be 32")).toBe("key_refused");
  expect(await says(400, "InvalidArgument", "Something else")).toBe("failed");
  expect(await says(403, "ExpiredRequest")).toBe("clock");
  for (const code of ["RequestTimeout", "IncompleteBody", "ClientDisconnect"]) expect(await says(400, code)).toBe("unreachable");

  const late = fake({ now: () => Date.now() + 20 * 60_000 });
  expect(await why(bucketStore(at(late), KEY, quick).list(""))).toBe("clock");
  await bucketStore(at(fake({ keeps: true })), KEY, quick).put("m/1", new Uint8Array(3));
}, 20_000);

test("one that is busy is asked again, one that never answers is given up on", async () => {
  const f = fake();
  let n = 0;
  f.refuse = () => (n++ % 3 ? undefined : n % 2 ? [503, "SlowDown"] : [429, "TooManyRequests"]);
  const s = bucketStore(at(f), KEY, quick);
  for (let i = 0; i < 9; i++) await s.put(`p/${i}`, new Uint8Array(3));
  expect((await s.list("p/")).length).toBe(9);
  // Some call too many questions at once a limit that is exceeded, or a quota: it passes, and the place isn't full.
  n = 0;
  f.refuse = () => (n++ % 3 ? undefined : n % 2 ? [503, "RequestLimitExceeded"] : [429, "QuotaExceeded"]);
  for (let i = 0; i < 6; i++) await s.put(`p/q${i}`, new Uint8Array(3));
  f.refuse = () => "hang";
  const from = performance.now();
  expect(await why(bucketStore(at(f), KEY, { timeoutMs: 60, tries: 2, waitMs: 5 }).get("p/1"))).toBe("unreachable");
  expect(performance.now() - from).toBeLessThan(5000);
});

test("a folder that isn't there is not made, and one that takes nothing says so", async () => {
  const gone = folderStore(join(dir, "disk", "Ducter Backup"));
  for (const p of [gone.put("p/1", new Uint8Array(1)), gone.get("key.json"), gone.list("m/"), gone.del("p/1")]) expect(await why(p)).toBe("not_there");
  expect(existsSync(join(dir, "disk"))).toBe(false);
  const root = join(dir, "ours");
  mkdirSync(root);
  const s = folderStore(root);
  await s.put("m/1", new Uint8Array(1));
  if (process.getuid?.() !== 0) {
    chmodSync(root, 0o500);
    expect(await why(s.put("m/2", new Uint8Array(1)))).toBe("not_allowed");
    chmodSync(root, 0o700);
  }
  // One that doesn't say more of itself is still there: left out, it would count as lost.
  if (process.getuid?.() !== 0) {
    chmodSync(join(root, "m"), 0o600);
    expect((await s.list("m/")).map((x) => [x.name, x.size])).toEqual([["m/1", undefined]]);
    chmodSync(join(root, "m"), 0o700);
  }
  // What a kill left half written is no piece. Whoever sent it takes it away, and nobody else, however old it is.
  for (const n of [".sending-me-abc", ".sending-abc"]) writeFileSync(join(root, n), "half"), utimesSync(join(root, n), new Date(0), new Date(0));
  expect((await s.list("")).map((x) => x.name)).toEqual([]);
  sweepFolder(root, "me");
  expect(readdirSync(root).sort()).toEqual([".sending-abc", "m"]);
});

test("a drive that took the content out of this computer: the names are enough, and one that is needed is asked for", async () => {
  const root = join(dir, "ours");
  mkdirSync(join(root, "p"), { recursive: true });
  writeFileSync(join(root, "p", ".abc.icloud"), "a stand-in");
  const s = folderStore(root, { waitMs: 60 });
  expect((await s.list("p/")).map((x) => x.name)).toEqual(["p/abc"]);
  expect(await why(s.get("p/abc"))).toBe("unreachable");
  // Deleted, it goes with its stand-in: else it would be listed for ever.
  await s.del("p/abc");
  expect(await s.list("p/")).toEqual([]);
});

test("a slow line isn't a silent one: what keeps arriving is waited for, and each try says that it is at it", async () => {
  let stops = false;
  const slow = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: () =>
      new Response(
        new ReadableStream({
          async start(c) {
            for (let i = 0; i < 6; i++) c.enqueue(new Uint8Array(1000)), await Bun.sleep(40);
            if (!stops) c.close();
          },
        }),
      ),
  });
  let alive = 0;
  const s = bucketStore({ endpoint: `http://127.0.0.1:${slow.port}`, bucket: "bk", region: "auto", prefix: "" }, KEY, { timeoutMs: 120, tries: 2, waitMs: 5, alive: () => void alive++ });
  expect((await s.get("p/1"))?.length).toBe(6000);
  expect(alive).toBe(1);
  stops = true;
  expect(await why(s.get("p/1"))).toBe("unreachable");
  expect(alive).toBe(3);
  await slow.stop(true);
});

test("a list that isn't whole, or doesn't go on, is never taken for a shorter one, and always ends", async () => {
  const f = fake({ page: 3 });
  const s = bucketStore(at(f), KEY, quick);
  for (let i = 0; i < 7; i++) await s.put(`m/${i}`, Buffer.from("x"));
  const lies: Record<string, (own: string) => string> = {
    empty: () => "",
    "cut short": (own) => own.slice(0, own.length - 30),
    "more, and not where": (own) => own.replace(/<NextContinuationToken>.*<\/NextContinuationToken>/, ""),
    "the same page for ever": (own) => own.replace(/<IsTruncated>.*?<\/IsTruncated>/, "<IsTruncated>true</IsTruncated>").replace(/<NextContinuationToken>.*?<\/NextContinuationToken>/, "").replace("<Contents>", "<NextContinuationToken>dDpk</NextContinuationToken><Contents>"),
  };
  for (const [what, lie] of Object.entries(lies)) {
    f.lie = async (_m, _k, url, own) => (url.searchParams.has("list-type") ? new Response(lie(await own.text())) : own);
    expect([what, await why(s.list("m/"))]).toEqual([what, "unreachable"]);
  }
  let n = 0;
  f.lie = (_m, _k, url, own) => (url.searchParams.has("list-type") ? new Response(`<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>${btoa(`t:d${n++}`)}</NextContinuationToken></ListBucketResult>`) : own);
  expect([await why(s.list("m/")), n < 50]).toEqual(["unreachable", true]);
  f.lie = undefined;
  expect((await s.list("m/")).length).toBe(7);
});

test("the folders in a bucket, many pages of them, also from a store that doesn't know what a folder is", async () => {
  const f = fake({ page: 2 });
  const s = bucketStore(at(f, { prefix: "" }), KEY, quick);
  for (const n of ["ducter-backup-10/p/1", "ducter-backup-2/key.json", "ducter-backup-2/m/1", "ducter-backup-2/m/2", "ducter-backup.txt", "ducter-backups/x", "else/1"]) await s.put(n, Buffer.from("x"));
  const all = ["ducter-backup-10/", "ducter-backup-2/", "ducter-backups/"];
  expect((await s.folders("ducter-backup")).sort()).toEqual(all);
  const plain = bucketStore(at(f, { prefix: "" }), KEY, { ...quick, fetch: (r) => fetch(r) });
  expect((await plain.folders("ducter-backup")).sort()).toEqual(all);
  f.lie = (_m, _k, url) =>
    url.searchParams.has("delimiter") ? new Response(`<ListBucketResult><IsTruncated>false</IsTruncated>${[...f.all.keys()].filter((k) => k.startsWith("ducter-backup")).map((k) => `<Contents><Key>${k}</Key></Contents>`).join("")}</ListBucketResult>`) : undefined;
  expect((await s.folders("ducter-backup")).sort()).toEqual(all);
});
