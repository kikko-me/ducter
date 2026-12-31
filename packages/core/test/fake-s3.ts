// A bucket on this computer for the backup tests: put, get, delete and list by pages, every request's signature and
// body hash checked, and as unkind as asked. The signature is worked out here from what arrived, never with the code
// under test. What it says and refuses is from Amazon's and Cloudflare's public pages; it can't show their real limits,
// certificates, network or what an account's key is allowed to do.
import { createHash, createHmac } from "node:crypto";

const MIN = 60_000;
const sha = (b: string | Uint8Array) => createHash("sha256").update(b).digest("hex");
const mac = (k: string | Buffer, s: string) => createHmac("sha256", k).update(s).digest();
/** RFC 3986, as Amazon asks: everything but letters, digits and -._~ as %XX. */
const esc = (s: string) => [...Buffer.from(s, "utf8")].map((c) => (/[A-Za-z0-9\-._~]/.test(String.fromCharCode(c)) ? String.fromCharCode(c) : `%${c.toString(16).toUpperCase().padStart(2, "0")}`)).join("");
/** Why this request's signature isn't good for this key, or nothing. */
function unsigned(req: Request, url: URL, host: string, o: { id: string; secret: string; regions: string[]; now: number }): [number, string, string?] | undefined {
  const m = /^AWS4-HMAC-SHA256\s+Credential=([^,\s]+)\s*,\s*SignedHeaders=([^,\s]+)\s*,\s*Signature=([0-9a-f]{64})$/.exec(req.headers.get("authorization") ?? "");
  if (!m) return [400, "AuthorizationHeaderMalformed"];
  const [, credential, names, signature] = m as unknown as [string, string, string, string];
  const [id, day, region, service, end] = credential.split("/");
  if (id !== o.id) return [403, "InvalidAccessKeyId"];
  if (service !== "s3" || end !== "aws4_request" || !o.regions.includes(region!)) return [400, "AuthorizationHeaderMalformed"];
  const date = req.headers.get("x-amz-date") ?? "";
  const at = Date.parse(date.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, "$1-$2-$3T$4:$5:$6Z"));
  if (!at || !date.startsWith(day!)) return [403, "AccessDenied"];
  if (Math.abs(o.now - at) > 15 * MIN) return [403, "RequestTimeTooSkewed"];
  const signed = names.split(";");
  // Everything of theirs has to be signed, and the host.
  for (const n of ["host", ...[...req.headers.keys()].filter((k) => k.startsWith("x-amz-"))]) if (!signed.includes(n)) return [403, "AccessDenied", `There were headers present in the request which were not signed: ${n}`];
  const head = signed.map((n) => `${n}:${(n === "host" ? host : (req.headers.get(n) ?? "")).trim().replace(/\s+/g, " ")}\n`).join("");
  const query = url.search.slice(1).split("&").filter(Boolean).map((x) => x.split("=").map((y) => esc(decodeURIComponent(y.replace(/\+/g, " "))))).map(([k, v]) => `${k}=${v ?? ""}`).sort().join("&");
  const path = url.pathname.split("/").map((x) => esc(decodeURIComponent(x))).join("/");
  const text = [req.method, path, query, head, names, req.headers.get("x-amz-content-sha256") ?? ""].join("\n");
  const key = [region!, "s3", "aws4_request"].reduce<Buffer>((k, x) => mac(k, x), mac(`AWS4${o.secret}`, day!));
  return mac(key, ["AWS4-HMAC-SHA256", date, `${day}/${region}/s3/aws4_request`, sha(text)].join("\n")).toString("hex") === signature ? undefined : [403, "SignatureDoesNotMatch"];
}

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
/** `region` with `mute`: refuses another and doesn't say which it wants. `hosted`: only takes the bucket in the host, as Aliyun does. `region`: refuses another and says its own.
 * `r2`: as Cloudflare says of its own: its names for the one region, and one write a second to the same name.
 * `keeps`: a bucket that keeps everything for a while (Object Lock): takes nothing without the body's MD5. */
export function fakeS3(o: { bucket?: string; id?: string; secret?: string; region?: string; hosted?: boolean; mute?: boolean; page?: number; r2?: boolean; keeps?: boolean; now?: () => number } = {}): FakeS3 {
  const { bucket = "bk", id = "made-up-id", secret = "made-up-secret", region = "auto", page = 1000 } = o;
  const all: FakeS3["all"] = new Map();
  const count: Record<string, number> = {};
  const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const no = (status: number, code: string, more = "") => new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<Error><Code>${code}</Code>${more.includes("<Message>") || code.includes("<Message>") ? "" : "<Message>Made up, as theirs would be.</Message>"}${more}<RequestId>made-up</RequestId></Error>`, { status, headers: { "content-type": "application/xml" } });
  const token = (after: string) => Buffer.from(`t:${after}`).toString("base64"); // with its + / and =, as theirs has
  const wrote = new Map<string, number>();
  const own = async (req: Request): Promise<Response> => {
    const url = new URL(req.url);
    const host = req.headers.get("host") ?? url.host;
    const inHost = host.startsWith(`${bucket}.`);
    const parts = url.pathname.slice(1).split("/").map(decodeURIComponent);
    const key = (inHost ? parts : parts.slice(1)).join("/");
    const h = req.headers;
    const body = new Uint8Array(await req.arrayBuffer());
    const said = /Credential=[^/]*\/\d*\/([^/]*)\//.exec(h.get("authorization") ?? "")?.[1] ?? "";
    const regions = o.r2 ? ["auto", "us-east-1", ""] : [region];
    const got = (o.r2 || o.region) && !regions.includes(said);
    count[req.method] = (count[req.method] ?? 0) + 1;
    const how = fake.refuse?.(req.method, key);
    if (how === "hang") return new Promise<Response>(() => {});
    if (how) return no(...how);
    if (o.hosted && !inHost) return no(403, "SecondLevelDomainForbidden");
    if (!inHost && parts[0] !== bucket) return no(404, "NoSuchBucket");
    if (got && o.r2) return no(400, "InvalidRegionName", `<Message>The region name '${xml(said)}' is not valid. Must be one of: wnam, enam, weur, eeur, apac, auto</Message>`);
    if (got) return no(400, "AuthorizationHeaderMalformed", o.mute ? "" : `<Region>${region}</Region>`);
    const bad = unsigned(req, url, host, { id, secret, regions, now: (o.now ?? Date.now)() });
    if (bad) return no(bad[0], bad[1], bad[2] ? `<Message>${xml(bad[2])}</Message>` : "");
    if (h.get("x-amz-content-sha256") !== "UNSIGNED-PAYLOAD" && sha(body) !== h.get("x-amz-content-sha256")) return no(400, "XAmzContentSHA256Mismatch");
    const md5 = createHash("md5").update(body);
    if (h.has("content-md5") && md5.copy().digest("base64") !== h.get("content-md5")) return no(400, "BadDigest");
    if (Buffer.byteLength(key) > 1024) return no(400, "KeyTooLongError");
    if (req.method === "PUT") {
      if (o.r2 && !h.has("content-length")) return no(411, "MissingContentLength");
      if (o.keeps && !h.has("content-md5")) return no(400, "InvalidRequest", "<Message>Content-MD5 OR x-amz-checksum- HTTP header is required for Put Object requests with Object Lock parameters</Message>");
      if (o.r2 && Date.now() - (wrote.get(key) ?? 0) < 1000) return no(429, "TooManyRequests");
      wrote.set(key, Date.now());
      return all.set(key, { bytes: body, at: Date.now() }), new Response(null, { headers: { etag: `"${md5.digest("hex")}"` } });
    }
    if (req.method === "DELETE") return all.delete(key), new Response(null, { status: 204 });
    if (url.searchParams.has("list-type")) {
      const [prefix, after] = [url.searchParams.get("prefix") ?? "", Buffer.from(url.searchParams.get("continuation-token") ?? "", "base64").toString("utf8").replace(/^t:/, "")];
      if (url.searchParams.has("continuation-token") && token(after) !== url.searchParams.get("continuation-token")) return no(400, "InvalidArgument");
      const cut = url.searchParams.get("delimiter");
      const top = (k: string) => (cut && k.includes(cut, prefix.length) ? k.slice(0, k.indexOf(cut, prefix.length) + 1) : k);
      const names = [...new Set([...all.keys()].filter((k) => k.startsWith(prefix)).map(top))].filter((k) => k > after).sort();
      const some = names.slice(0, Math.min(page, Number(url.searchParams.get("max-keys") ?? 1000)));
      const more = names.length > some.length;
      return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Name>${bucket}</Name><Prefix>${xml(prefix)}</Prefix><KeyCount>${some.length}</KeyCount><MaxKeys>1000</MaxKeys><IsTruncated>${more}</IsTruncated>${more ? `<NextContinuationToken>${token(some.at(-1)!)}</NextContinuationToken>` : ""}${some.map((k) => cut && k.endsWith(cut) ? `<CommonPrefixes><Prefix>${xml(k)}</Prefix></CommonPrefixes>` : `<Contents><Key>${xml(k)}</Key><LastModified>${new Date(all.get(k)!.at).toISOString()}</LastModified><ETag>&quot;made-up&quot;</ETag><Size>${all.get(k)!.bytes.length}</Size></Contents>`).join("")}</ListBucketResult>`, { headers: { "content-type": "application/xml" } });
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
