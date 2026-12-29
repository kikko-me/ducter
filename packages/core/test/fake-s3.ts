// A bucket on this computer for the backup tests: put, get, delete and list by pages, every request's signature and
// body hash checked, and as unkind as asked.
import { createHash } from "node:crypto";
import { sign } from "../src/backup-store.ts";

export interface FakeS3 {
  url: string;
  all: Map<string, { bytes: Uint8Array; at: number }>;
  count: Record<string, number>;
  /** Answers with this instead, while it says something. */
  refuse?: (method: string, key: string) => [number, string] | "hang" | undefined;
  /** What it says in place of its own good answer; undefined: its own. */
  lie?: (method: string, key: string, url: URL, own: Response) => Response | Promise<Response> | undefined;
  /** The same store without a server: for BucketOpts.fetch. */
  answer(req: Request): Promise<Response>;
  stop(): void;
}
/** `region` with `mute`: refuses another and doesn't say which it wants. `hosted`: only takes the bucket in the host, as Aliyun does. `region`: refuses another and says its own. */
export function fakeS3(o: { bucket?: string; id?: string; secret?: string; region?: string; hosted?: boolean; mute?: boolean; page?: number } = {}): FakeS3 {
  const { bucket = "bk", id = "made-up-id", secret = "made-up-secret", region = "auto", page = 1000 } = o;
  const all: FakeS3["all"] = new Map();
  const count: Record<string, number> = {};
  const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const no = (status: number, code: string, more = "") => new Response(`<?xml version="1.0"?><Error><Code>${code}</Code>${more}</Error>`, { status });
  const own = async (req: Request): Promise<Response> => {
    const url = new URL(req.url);
    const host = req.headers.get("host") ?? url.host;
    const inHost = host.startsWith(`${bucket}.`);
    const parts = url.pathname.slice(1).split("/").map(decodeURIComponent);
    const key = (inHost ? parts : parts.slice(1)).join("/");
    const h = req.headers;
    const body = new Uint8Array(await req.arrayBuffer());
    const got = o.region && !h.get("authorization")?.includes(`/${region}/s3/`);
    count[req.method] = (count[req.method] ?? 0) + 1;
    const how = fake.refuse?.(req.method, key);
    if (how === "hang") return new Promise<Response>(() => {});
    if (how) return no(...how);
    if (o.hosted && !inHost) return no(403, "SecondLevelDomainForbidden");
    if (!inHost && parts[0] !== bucket) return no(404, "NoSuchBucket");
    if (got) return no(400, "AuthorizationHeaderMalformed", o.mute ? "" : `<Region>${region}</Region>`);
    const signed = new URL(url);
    signed.host = host;
    if (sign({ method: req.method, url: signed, hash: h.get("x-amz-content-sha256")!, date: h.get("x-amz-date")!, region, id, secret }) !== h.get("authorization")) return no(403, h.get("authorization")?.includes(id) ? "SignatureDoesNotMatch" : "InvalidAccessKeyId");
    if (createHash("sha256").update(body).digest("hex") !== h.get("x-amz-content-sha256")) return no(400, "XAmzContentSHA256Mismatch");
    if (req.method === "PUT") return all.set(key, { bytes: body, at: Date.now() }), new Response();
    if (req.method === "DELETE") return all.delete(key), new Response(null, { status: 204 });
    if (url.searchParams.has("list-type")) {
      const [prefix, after] = [url.searchParams.get("prefix") ?? "", url.searchParams.get("continuation-token") ?? ""];
      const cut = url.searchParams.get("delimiter");
      const top = (k: string) => (cut && k.includes(cut, prefix.length) ? k.slice(0, k.indexOf(cut, prefix.length) + 1) : k);
      const names = [...new Set([...all.keys()].filter((k) => k.startsWith(prefix)).map(top))].filter((k) => k > after).sort();
      const some = names.slice(0, page);
      const more = names.length > some.length;
      return new Response(`<?xml version="1.0"?><ListBucketResult><IsTruncated>${more}</IsTruncated>${more ? `<NextContinuationToken>${xml(some.at(-1)!)}</NextContinuationToken>` : ""}${some.map((k) => cut && k.endsWith(cut) ? `<CommonPrefixes><Prefix>${xml(k)}</Prefix></CommonPrefixes>` : `<Contents><Key>${xml(k)}</Key><LastModified>${new Date(all.get(k)!.at).toISOString()}</LastModified><Size>${all.get(k)!.bytes.length}</Size></Contents>`).join("")}</ListBucketResult>`);
    }
    const x = all.get(key);
    return x ? new Response(x.bytes as Uint8Array<ArrayBuffer>) : no(404, "NoSuchKey");
  };
  const answer = async (req: Request) => {
    const r = await own(req);
    const url = new URL(req.url);
    return (r.ok && (await fake.lie?.(req.method, decodeURIComponent(url.pathname.slice(1)).replace(`${bucket}/`, ""), url, r))) || r;
  };
  const server = Bun.serve({ port: 0, hostname: "127.0.0.1", maxRequestBodySize: 1 << 28, fetch: answer });
  const fake: FakeS3 = { url: `http://127.0.0.1:${server.port}`, all, count, answer, stop: () => void server.stop(true) };
  return fake;
}
