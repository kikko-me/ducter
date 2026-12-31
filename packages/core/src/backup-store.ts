// D1212 (design/backup.md "The store"): the two places a backup's pieces can be, behind the same four verbs
// (backup-pieces.ts): a folder, and a bucket that speaks S3, signed by ourselves. Every error says why in a word the
// screens have, and nothing waits without an end.
import { spawn } from "node:child_process";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { existsSync, lstatSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { lstat, mkdir, open } from "node:fs/promises";
import { join } from "node:path";
import type { BackupWhy } from "@ducter/protocol/src/backup.ts";
import type { Entry, PieceStore } from "./backup-pieces.ts";
import { syncDir } from "./move-state.ts";

export type StoreWhy = Extract<BackupWhy, "unreachable" | "not_there" | "key_refused" | "no_access" | "read_only" | "no_bucket" | "region" | "full" | "clock" | "not_allowed" | "failed"> /** It may not be deleted or written over yet (a bucket's own lock). */ | "locked";
export class StoreError extends Error {
  /** Only this name's trouble: the place gives others (`heard`). */
  one?: true;
  /** There, and not a byte in it. */
  empty?: true;
  constructor(
    readonly why: StoreWhy,
    detail = "",
    /** The region the store says the bucket is in. */
    readonly region?: string,
  ) {
    super(detail || why);
  }
}

// ---------- a folder ----------

/** The system's own word for what is wrong with a folder. */
function folderError(e: unknown, root: string): Error {
  if (e instanceof StoreError) return e;
  const code = (e as { code?: string }).code ?? "";
  if (code === "ENOSPC" || code === "EDQUOT") return new StoreError("full", code);
  // The folder went away under us: a disk pulled out, a NAS switched off.
  if (["ENOENT", "ENXIO", "EIO", "ENODEV", "ESTALE", "EHOSTDOWN", "EHOSTUNREACH", "ENOTCONN", "ETIMEDOUT", "ENOTDIR"].includes(code) || !existsSync(root)) return new StoreError("not_there", code);
  if (code === "EPERM" || code === "EACCES" || code === "EROFS") return new StoreError("not_allowed", code);
  return new StoreError("failed", code || (e as Error).message);
}
/** iCloud on older Macs leaves `.name.icloud` in place of a file whose content is only in the cloud. */
const AWAY = /^\.(.+)\.icloud$/;
const TMP = ".sending-";

/** `root`: our own folder, there already. It is never made here: an empty place where a disk was is not that disk. */
export function folderStore(root: string, o: { waitMs?: number; /** Whose night this is (sweepFolder). */ who?: string } = {}): PieceStore {
  const half = () => join(root, `${TMP}${o.who ? `${o.who}-` : ""}${randomBytes(6).toString("hex")}`);
  const safe = async <T>(f: () => Promise<T>): Promise<T> => {
    try {
      return await f();
    } catch (e) {
      throw folderError(e, root);
    }
  };
  const there = () => {
    if (!statSync(root).isDirectory()) throw new StoreError("not_there");
  };
  /** A folder of ours. A link in its place isn't one: nothing outside is ever read, written or deleted. */
  const inside = (name: string) => {
    there();
    const dir = join(root, name.slice(0, Math.max(0, name.lastIndexOf("/")))); // no "/" at its end: that would follow a link
    for (let at = name.indexOf("/"); at >= 0; at = name.indexOf("/", at + 1)) {
      const st = lstatSync(join(root, name.slice(0, at)), { throwIfNoEntry: false });
      if (!st) return undefined;
      if (!st.isDirectory()) throw new StoreError("failed", "not a folder of ours");
    }
    return dir;
  };
  const isFile = (path: string) => Boolean(lstatSync(path, { throwIfNoEntry: false })?.isFile());
  const away = (path: string) => ((cut) => `${path.slice(0, cut + 1)}.${path.slice(cut + 1)}.icloud`)(path.lastIndexOf("/"));
  return {
    put: (name, bytes) =>
      safe(async () => {
        if (!inside(name)) await mkdir(join(root, name.slice(0, name.lastIndexOf("/"))), { recursive: true });
        const tmp = half();
        try {
          const f = await open(tmp, "wx", 0o600);
          try {
            await f.writeFile(bytes);
            await f.sync().catch((e) => (["EINVAL", "ENOTSUP", "ENOSYS"].includes(e.code) ? undefined : Promise.reject(e))); // not every share can
          } finally {
            await f.close();
          }
          renameSync(tmp, join(root, name));
          rmSync(away(join(root, name)), { force: true });
          syncDir(join(root, name, ".."));
        } catch (e) {
          rmSync(tmp, { force: true });
          throw e;
        }
      }),
    get: (name) =>
      safe(async () => {
        if (!inside(name)) return undefined;
        const path = join(root, name);
        if (!existsSync(path) && existsSync(away(path))) {
          spawn("brctl", ["download", path], { stdio: "ignore" }).on("error", () => {});
          for (const until = Date.now() + (o.waitMs ?? 120_000); !existsSync(path) && Date.now() < until; ) await Bun.sleep(200);
          if (!existsSync(path)) throw new StoreError("unreachable", "still only in the cloud");
        }
        return isFile(path) ? new Uint8Array(readFileSync(path)) : undefined;
      }),
    list: (prefix) =>
      safe(async () => {
        const out = new Map<string, Entry>();
        const top = prefix.slice(0, prefix.lastIndexOf("/") + 1);
        if (!inside(prefix)) return [];
        // Pieces lie in folders of their own there (backup-pieces.ts `placed`).
        const under = top === "p/" || top === "f/" ? readdirSync(join(root, top)).filter((n) => /^([0-9a-f]{2}|[0-9a-f]{32})$/.test(n) && lstatSync(join(root, top, n), { throwIfNoEntry: false })?.isDirectory()) : [];
        for (const [dir, n] of [top, ...under.map((n) => `${top}${n}/`)].flatMap((d) => readdirSync(join(root, d)).map((n) => [d, n] as const))) {
          const name = `${dir}${AWAY.exec(n)?.[1] ?? n}`;
          if (!name.startsWith(prefix) || (n.startsWith(".") && !AWAY.test(n))) continue;
          // Names and times only: a drive that took the content out of this computer isn't asked for it.
          // One that is there and doesn't say more is still there: left out, it would count as gone.
          const st = await lstat(join(root, dir, n)).catch((e) => (e.code === "ENOENT" ? undefined : ("unsaid" as const)));
          if (st === "unsaid") out.set(name, { name, at: Date.now() });
          else if (st?.isFile() && !(AWAY.test(n) && out.has(name))) out.set(name, { name, at: st.mtimeMs, ...(AWAY.test(n) ? {} : { size: st.size }) });
        }
        return [...out.values()];
      }),
    del: (name) =>
      safe(async () => {
        if (!inside(name)) return;
        rmSync(join(root, name), { force: true });
        rmSync(away(join(root, name)), { force: true }); // its stand-in is it too
      }),
    time: () =>
      safe(async () => {
        there();
        const tmp = half();
        try {
          await (await open(tmp, "wx", 0o600)).close();
          return statSync(tmp).mtimeMs;
        } finally {
          rmSync(tmp, { force: true });
        }
      }),
  };
}
// ---------- what a failure means ----------

/** These are never about one name. */
const PLACE_ONLY: readonly StoreWhy[] = ["no_bucket", "region", "clock"];
/** These may be over in a moment: a NAS that reconnects, a disk that wakes. */
const PASSES: readonly StoreWhy[] = ["unreachable", "not_there", "failed"];
/** So long one name after another may keep us waiting in vain before it is the place that doesn't answer. */
const IN_VAIN = 10 * 60_000;
/**
 * What it means when a place doesn't do what it was asked. A read that fails is tried again first; what fails still is that
 * name's own trouble (`one`) while another name there gives its bytes, else the whole place's. No bytes at all wasn't read
 * either: a drive shows a file before it has its content.
 */
export function heard(store: PieceStore, o: { now?: () => number; again?: Pick<BucketOpts, "tries" | "waitMs"> } = {}): PieceStore {
  const now = o.now ?? (() => performance.now());
  let last: string | undefined;
  let vain = 0;
  const get = async (name: string) => {
    const b = await store.get(name);
    if (b && !b.length) throw Object.assign(new StoreError("unreachable", "there, and nothing in it"), { empty: true });
    return b;
  };
  const answers = async (not: string) => {
    try {
      const some = async (prefix: string) => (await store.list(prefix)).map((x) => x.name).sort().slice(-3);
      for (const names of [async () => (last ? [last] : []), () => some("key"), () => some("m/")])
        for (const n of await names())
          if (n !== not)
            try {
              if (await get(n)) return true;
            } catch (e) {
              if (!(e instanceof StoreError)) throw e;
            }
    } catch (e) {
      if (!(e instanceof StoreError)) throw e;
    }
    return false;
  };
  const asked = async <T>(name: string, f: () => Promise<T>, tries = 1): Promise<T> => {
    const from = now();
    for (let n = 1; ; n++)
      try {
        return await f();
      } catch (e) {
        if (!(e instanceof StoreError) || e.why === "locked" || PLACE_ONLY.includes(e.why)) throw e;
        if (n < tries && PASSES.includes(e.why)) {
          await Bun.sleep(Math.min(o.again?.waitMs ?? 1000, 125 * 2 ** n));
          continue;
        }
        vain += now() - from;
        if (vain < IN_VAIN && (await answers(name))) e.one = true;
        throw e;
      }
  };
  return {
    get: (name) =>
      asked(
        name,
        async () => {
          const b = await get(name);
          if (b) last = name;
          vain = 0;
          return b;
        },
        o.again ? Math.min(o.again.tries ?? 3, 3) : 1,
      ),
    put: (name, bytes) => asked(name, () => store.put(name, bytes)),
    del: (name) => asked(name, () => store.del(name)),
    list: (prefix) => store.list(prefix),
    ...(store.time ? { time: () => store.time!() } : {}),
  };
}

/** What a kill left half written in the folder: `who`'s own, by whoever has the lock of its nights now, so nobody is at it. */
export function sweepFolder(root: string, who: string): void {
  try {
    for (const n of readdirSync(root)) if (n.startsWith(`${TMP}${who}-`)) rmSync(join(root, n), { force: true });
  } catch {}
}

// ---------- a bucket ----------

export interface Bucket {
  /** https://… without the bucket in it. */
  endpoint: string;
  bucket: string;
  region: string;
  /** The bucket is part of the host (Aliyun, Tencent), not of the path. */
  hosted?: boolean;
  /** Our own folder in it, with a "/" at the end. */
  prefix: string;
}
export interface BucketKey {
  id: string;
  secret: string;
}

const hmac = (k: string | Buffer, s: string) => createHmac("sha256", k).update(s).digest();
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** AWS Signature Version 4, with the body's own hash: a store refuses a body that was changed on the way. */
export function sign(o: { method: string; url: URL; hash: string; date: string; region: string } & BucketKey): string {
  const day = o.date.slice(0, 8);
  const scope = `${day}/${o.region}/s3/aws4_request`;
  const names = "host;x-amz-content-sha256;x-amz-date";
  const query = [...o.url.searchParams].map(([k, v]) => `${enc(k)}=${enc(v)}`).sort().join("&");
  const req = [o.method, o.url.pathname, query, `host:${o.url.host}`, `x-amz-content-sha256:${o.hash}`, `x-amz-date:${o.date}`, "", names, o.hash].join("\n");
  const key = hmac(hmac(hmac(hmac(`AWS4${o.secret}`, day), o.region), "s3"), "aws4_request");
  return `AWS4-HMAC-SHA256 Credential=${o.id}/${scope}, SignedHeaders=${names}, Signature=${hmac(key, ["AWS4-HMAC-SHA256", o.date, scope, createHash("sha256").update(req).digest("hex")].join("\n")).toString("hex")}`;
}

/** A computer on the person's own network, or this one: a NAS there often has no certificate. */
const HOME = /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+|[a-z0-9-]+|[a-z0-9.-]+\.(local|lan|home|internal|home\.arpa)|\[(::1|f[cd][0-9a-f:]+)\])$/;
/** Where a bucket is; `bare`: typed without http or https, for a computer of their own, so it may be either. */
export type BucketFound = Omit<Bucket, "prefix"> & { bare?: true };
/** Where a bucket is, from what the person pasted: the store's own page often shows the address with the bucket in it. */
export function bucketAt(raw: { address: string; bucket: string; region?: string }): BucketFound | undefined {
  const bucket = raw.bucket.trim();
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw.address.trim()) ? raw.address.trim() : `https://${raw.address.trim()}`);
  } catch {
    return undefined;
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{1,62}$/.test(bucket) || url.username || url.search || !/[.:]|^localhost$/.test(url.host)) return undefined;
  let host = url.host.toLowerCase();
  if (host.startsWith(`${bucket.toLowerCase()}.`)) host = host.slice(bucket.length + 1);
  const path = url.pathname.replace(/^\/+|\/+$/g, "");
  if (path && path !== bucket && !(path.startsWith(`${bucket}/`) && /^ducter-backup[^/]*$/.test(path.slice(bucket.length + 1)))) return undefined; // also as our own page shows it
  const region =
    (/\.r2\.cloudflarestorage\.com$/.test(host) ? "auto" : undefined) || // it has no other
    raw.region?.trim() ||
    /^s3[.-](?:dualstack\.)?([a-z0-9-]+)\.(?:amazonaws|backblazeb2|wasabisys|scw|ovh|io\.cloud\.ovh)\./.exec(host)?.[1] ||
    /^(?:oss-|cos\.)([a-z0-9-]+?)(?:-internal)?\.(?:aliyuncs|myqcloud)\.com$/.exec(host)?.[1] ||
    "us-east-1";
  const bare = !/^https?:\/\//i.test(raw.address.trim()) && HOME.test(host.replace(/:\d+$/, ""));
  return { endpoint: `${url.protocol}//${host}`, bucket, region, ...(bare ? { bare } : {}), ...(/\.(aliyuncs|myqcloud)\.com$/.test(host) ? { hosted: true } : {}) };
}

const text = (s: string) => s.replace(/&#(x?)([0-9a-fA-F]+);/g, (_, x: string, n: string) => String.fromCodePoint(Number.parseInt(n, x ? 16 : 10))).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const tag = (xml: string, name: string) => {
  const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml);
  return m ? text(m[1]!) : undefined;
};

/** A region in one of Amazon's own addresses. */
const AWS = /\bs3[.-](?:dualstack\.)?([a-z0-9-]+)\.amazonaws\.com/;
/** The same store where that region is: at Amazon, and with others that name theirs in the address, it is another host. */
function inRegion(b: Omit<Bucket, "prefix">, region: string): Omit<Bucket, "prefix"> {
  const url = new URL(b.endpoint);
  const host = url.host.replace(/^s3\.amazonaws\.com$/, `s3.${region}.amazonaws.com`).replace(/^(s3[.-](?:dualstack\.)?)[a-z0-9-]+(?=\.(?:amazonaws|backblazeb2|wasabisys|scw)\.)/, `$1${region}`);
  return { ...b, endpoint: `${url.protocol}//${host}`, region };
}

/** A store's refusal, as one of ours. Its own code first: the same status means many things. */
function refusal(status: number, body: string, method: string): StoreError {
  const code = tag(body, "Code") ?? "";
  const said = `${status} ${code}`.trim();
  // In a field of its own, in its words, or in the address it sends to.
  const region = tag(body, "Region") ?? /expecting '([a-z0-9-]+)'/i.exec(tag(body, "Message") ?? "")?.[1] ?? AWS.exec(tag(body, "Endpoint") ?? "")?.[1];
  if (code === "RequestTimeTooSkewed" || code === "RequestExpired" || code === "ExpiredRequest" || code === "RequestTimeTooLarge") return new StoreError("clock", said);
  if (code === "NoSuchBucket" || code === "InvalidBucketName") return new StoreError("no_bucket", said);
  if (code === "AuthorizationHeaderMalformed" || code === "PermanentRedirect" || code === "IllegalLocationConstraintException" || code === "InvalidRegionName" || code === "InvalidRegion") return new StoreError("region", said, region);
  // Its status first: some call too many questions at once a limit exceeded. It passes.
  // So does a body that was cut on its way, which some call the asker's fault.
  if (status === 408 || status === 429 || (status >= 500 && status !== 507) || /^(RequestTimeout|IncompleteBody|ClientDisconnect|BadDigest|XAmzContentSHA256Mismatch|ConditionalRequestConflict|OperationAborted)$/.test(code)) return new StoreError("unreachable", said);
  if (/Quota|Full|InsufficientStorage|TooManyBytes|LimitExceeded|CapExceeded/i.test(code) || status === 507) return new StoreError("full", said);
  if (/Lock|Retention|Immutable|WORM/i.test(code) || (status === 409 && method !== "GET")) return new StoreError("locked", said);
  // R2 calls a key of the wrong length an invalid argument.
  // Known, and not let in here. Whoever writes has listed the bucket before: that key reads.
  if (status === 403 && !/^(InvalidAccessKeyId|SignatureDoesNotMatch|InvalidSecurity|InvalidToken|Unauthorized|NotSignedUp)$/.test(code)) return new StoreError(method === "PUT" ? "read_only" : "no_access", said);
  if (status === 401 || status === 403 || (code === "InvalidArgument" && /credential|access key/i.test(tag(body, "Message") ?? ""))) return new StoreError("key_refused", said);
  return new StoreError("failed", said);
}

export interface BucketOpts {
  /** How long nothing may move. Sending has its size on top: a piece may take as long as a slow line needs for it. */
  timeoutMs?: number;
  tries?: number;
  /** The longest wait between two tries. */
  waitMs?: number;
  /** Before each try: it goes on. */
  alive?: () => void;
  /** Test seam: what answers. */
  fetch?: (req: Request) => Promise<Response>;
}
/** Pages of a list that bring nothing new before the store is taken for one that doesn't answer. */
const EMPTY_PAGES = 20;
/** Bytes in a millisecond on the slowest line that still counts as one. */
const SLOWEST = 16;
/** `folders`: the names one level below a prefix, each with its "/". */
export function bucketStore(b: Bucket, key: BucketKey, o: BucketOpts = {}): PieceStore & { folders(prefix: string): Promise<string[]> } {
  const base = new URL(b.endpoint);
  let clock: number | undefined;
  async function ask(method: "GET" | "PUT" | "DELETE", name: string | undefined, body?: Uint8Array, query: Record<string, string> = {}): Promise<Uint8Array | undefined> {
    const path = name === undefined ? "" : (b.prefix + name).split("/").map(enc).join("/");
    const url = new URL(b.hosted ? `${base.protocol}//${b.bucket}.${base.host}/${path}` : `${base.origin}/${enc(b.bucket)}${path ? `/${path}` : ""}`);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
    const hash = createHash("sha256").update(body ?? "").digest("hex");
    for (let n = 1; ; n++) {
      const date = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
      let e: StoreError;
      o.alive?.();
      const quiet = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const wait = (ms: number) => (clearTimeout(timer), (timer = setTimeout(() => quiet.abort(), ms)));
      try {
        wait((o.timeoutMs ?? 60_000) + (body?.length ?? 0) / SLOWEST);
        const r = await (o.fetch ? (u: URL, i: RequestInit) => o.fetch!(new Request(u.href, i)) : fetch)(url, {
          method,
          ...(body ? { body: body as Uint8Array<ArrayBuffer> } : {}),
          redirect: "manual",
          signal: quiet.signal,
          // The body's MD5 too: where a bucket keeps everything for a while (Object Lock), nothing is taken without it.
          headers: { ...(body ? { "content-md5": createHash("md5").update(body).digest("base64") } : {}), "x-amz-content-sha256": hash, "x-amz-date": date, authorization: sign({ method, url, hash, date, region: b.region, ...key }) },
        });
        clock = Date.parse(r.headers.get("date") ?? "") || undefined;
        const some: Uint8Array[] = [];
        if (r.body) for await (const b of r.body) some.push(b as Uint8Array), wait(o.timeoutMs ?? 60_000);
        const got = new Uint8Array(Buffer.concat(some));
        if (r.ok) return got;
        const words = Buffer.from(got.subarray(0, 4096)).toString("utf8");
        if (r.status === 404 && name !== undefined && tag(words, "Code") !== "NoSuchBucket") return undefined;
        e = refusal(r.status, words || (r.status === 404 ? "<Code>NoSuchBucket</Code>" : ""), method);
        const region = r.headers.get("x-amz-bucket-region");
        if (region && region !== b.region) e = new StoreError("region", e.message, region);
      } catch (err) {
        e = new StoreError("unreachable", (err as { code?: string }).code ?? (err as Error).name);
      } finally {
        clearTimeout(timer);
      }
      if (e.why !== "unreachable" || n >= (o.tries ?? 6)) throw e;
      await Bun.sleep((0.5 + Math.random() / 2) * Math.min(o.waitMs ?? 30_000, 250 * 2 ** n));
    }
  }
  /** Every page of a list, whole or not at all: one that was cut on its way must never pass for a shorter one. */
  async function pages(prefix: string, query: Record<string, string>, take: (xml: string) => number): Promise<void> {
    const been = new Set<string>();
    for (let next = "", idle = 0; ; ) {
      const xml = Buffer.from((await ask("GET", undefined, undefined, { "list-type": "2", prefix: b.prefix + prefix, ...query, ...(next ? { "continuation-token": next } : {}) }))!).toString("utf8");
      // A sign-in page in the way, nothing at all, or half of it.
      if (!/<ListBucketResult[\s>/]/.test(xml) || !/<\/ListBucketResult>\s*$/.test(xml)) throw new StoreError("unreachable", "not a bucket's list, or not all of it");
      idle = take(xml) ? 0 : idle + 1;
      if (tag(xml, "IsTruncated")?.trim() !== "true") return;
      been.add(next);
      next = tag(xml, "NextContinuationToken") ?? "";
      if (!next || been.has(next) || idle >= EMPTY_PAGES) throw new StoreError("unreachable", "a list that doesn't go on");
    }
  }
  return {
    async put(name, bytes) {
      if ((await ask("PUT", name, bytes)) === undefined) throw new StoreError("no_bucket", "404");
    },
    get: (name) => ask("GET", name),
    async time() {
      await ask("GET", undefined, undefined, { "list-type": "2", prefix: `${b.prefix}key-`, "max-keys": "1" });
      return clock;
    },
    async del(name) {
      await ask("DELETE", name);
    },
    async list(prefix) {
      const out = new Map<string, Entry>();
      await pages(prefix, {}, (xml) => {
        const had = out.size;
        for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
          const k = tag(m[1]!, "Key");
          if (k?.startsWith(b.prefix)) out.set(k, { name: k.slice(b.prefix.length), at: Date.parse(tag(m[1]!, "LastModified") ?? "") || 0, ...((n) => (n ? { size: Number(n) } : {}))(tag(m[1]!, "Size")) });
        }
        return out.size - had;
      });
      return [...out.values()];
    },
    async folders(prefix) {
      const out = new Set<string>();
      const add = (name: string | undefined) => name?.startsWith(b.prefix + prefix) && name.indexOf("/", b.prefix.length) >= 0 && out.add(name.slice(b.prefix.length, name.indexOf("/", b.prefix.length) + 1));
      await pages(prefix, { delimiter: "/" }, (xml) => {
        const [had, all] = [out.size, [...xml.matchAll(/<CommonPrefixes>([\s\S]*?)<\/CommonPrefixes>/g)]];
        for (const m of all) add(tag(m[1]!, "Prefix"));
        // A store that doesn't know "/" names everything in them instead.
        const each = [...xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)];
        for (const m of each) add(tag(m[1]!, "Key"));
        return out.size - had + each.length;
      });
      return [...out];
    },
  };
}

/**
 * The bucket as it answers: its region from its own word, its name in the host where the path isn't taken, and http where a computer
 * of the person's own has no https (what is sent is locked before it leaves, and the key only signs). Throws why not.
 */
export async function findBucket({ bare, ...at }: BucketFound, key: BucketKey, o: BucketOpts = {}): Promise<Omit<Bucket, "prefix">> {
  let b = at;
  if (bare) {
    const plain = { ...at, endpoint: at.endpoint.replace(/^https:/, "http:") };
    const quick = { ...o, tries: 1 };
    try {
      return await findBucket(at, key, quick);
    } catch (e) {
      if (!(e instanceof StoreError) || e.why !== "unreachable") throw e;
      const no = await findBucket(plain, key, quick).then((b) => b, (x) => x as unknown);
      if (!(no instanceof StoreError)) return no as Omit<Bucket, "prefix">;
      if (no.why !== "unreachable") throw no; // it answers there, and says why not
    }
  }
  const been = new Set<string>();
  for (;;) {
    been.add(JSON.stringify(b));
    let to: typeof b;
    try {
      await bucketStore({ ...b, prefix: "" }, key, { tries: 3, ...o }).list("key-");
      return b;
    } catch (e) {
      if (!(e instanceof StoreError)) throw e;
      if (e.region && /^[a-z0-9-]{1,60}$/i.test(e.region)) to = inRegion(b, e.region);
      else if (/SecondLevelDomainForbidden|PermanentRedirect|VirtualHost|InvalidRequest|PathStyle/i.test(e.message)) to = { ...b, hosted: !b.hosted };
      else throw e;
      if (been.has(JSON.stringify(to))) throw e; // its own word was followed, and it still says no
    }
    b = to;
  }
}
