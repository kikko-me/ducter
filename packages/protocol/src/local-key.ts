// In Ducter's container image a caller on loopback also shows a secret (design/box.md). On an ordinary
// computer whoever is on it is trusted; in the container Ducter's Chrome is there too, and a page that
// broke out of it could reach Ducter's port. The secret is a file in Ducter's folder, which Chrome's
// fence keeps from it: the command line reads it by itself, nobody types it.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { inImage } from "./image.ts";

export const LOCAL_KEY_FILE = "local-key";
export const LOCAL_KEY_HEADER = "x-ducter-local";

let folder: string | undefined;
let asked: boolean | undefined;
const wanted = () => asked ?? inImage();
const dir = () => folder ?? process.env.DUCTER_DATA_DIR ?? join(homedir(), ".ducter");

function read(): string | undefined {
  try {
    const k = readFileSync(join(dir(), LOCAL_KEY_FILE), "utf8").trim();
    return /^[A-Za-z0-9_-]{43}$/.test(k) ? k : undefined;
  } catch {
    return undefined;
  }
}

/** Which folder's key this program shows or asks for. `on`: tests; otherwise only in the image. */
export function useLocalKey(dataDir: string | undefined, on?: boolean): void {
  folder = dataDir;
  asked = on;
}

/** Whoever listens makes it, once; the same one stays for the stand-in and the next start. */
export function ensureLocalKey(dataDir: string): void {
  folder = dataDir;
  if (!wanted() || read()) return;
  mkdirSync(dataDir, { recursive: true });
  const p = join(dataDir, LOCAL_KEY_FILE);
  const tmp = `${p}.${process.pid}.tmp`;
  writeFileSync(tmp, randomBytes(32).toString("base64url") + "\n", { mode: 0o600 });
  renameSync(tmp, p);
}

/** What a caller of ours sends with a request over loopback; nothing outside the image. */
export function localHeaders(): Record<string, string> {
  const k = wanted() ? read() : undefined;
  return k ? { [LOCAL_KEY_HEADER]: k } : {};
}

/** Whether the key is asked for here and this program can't read it: it isn't Ducter's own user or folder. */
export const localKeyMissing = (): boolean => wanted() && !read();

/** Whether a loopback request is from something of ours. No key to compare with: no. */
export function fromOurs(headers: Headers): boolean {
  if (!wanted()) return true;
  const have = Buffer.from(read() ?? "");
  const got = Buffer.from(headers.get(LOCAL_KEY_HEADER) ?? "");
  return have.length > 0 && have.length === got.length && timingSafeEqual(have, got);
}
