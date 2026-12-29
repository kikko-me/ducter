// D1021: 拿文件 / Bring files, on the computer that has them (a worker, or the home itself).
// `bringLook` says what each asked path is (a file or a folder, how big) or why it can't go;
// `bringPack` reads one of them for the home: a file as it is, a folder as a tar of the files
// that go (keys, sign-ins and the agents' own folders inside it are left out, protocol's
// BRING_NEVER). Read only: nothing here is changed, moved or removed.
import { spawnSync } from "node:child_process";
import { lstatSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { BRING_LIMITS, bringRefused, bringSkipped, type BringItem } from "@ducter/protocol/src/bring-files.ts";

export type BringLook = { ok: true; item: BringItem } | { ok: false; path: string; why: string };

const expand = (p: string, home: string) => (p === "~" ? home : p.startsWith("~/") ? join(home, p.slice(2)) : p);

/** The files under `dir` that go (relative to it), with their bytes; stops counting past the caps. */
function walk(dir: string, home: string): { files: string[]; bytes: number; at: number; over: boolean } {
  const files: string[] = [];
  let bytes = 0;
  let at = 0;
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop()!;
    let names: string[];
    try {
      names = readdirSync(d);
    } catch {
      continue;
    }
    for (const n of names) {
      const abs = join(d, n);
      if (bringSkipped(abs, home)) continue;
      let st;
      try {
        st = lstatSync(abs);
      } catch {
        continue;
      }
      // A link is not followed: it could lead anywhere on the disk.
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) stack.push(abs);
      else if (st.isFile()) {
        files.push(relative(dir, abs));
        bytes += st.size;
        at = Math.max(at, Math.round(st.mtimeMs));
        if (files.length > BRING_LIMITS.filesPerDir || bytes > BRING_LIMITS.bytes) return { files, bytes, at, over: true };
      }
    }
  }
  return { files: files.sort(), bytes, at, over: false };
}

/** What one asked path is, on this computer. */
export function bringLook(said: string, o: { home?: string } = {}): BringLook {
  const home = o.home ?? homedir();
  const raw = String(said ?? "").trim();
  if (!raw) return { ok: false, path: raw, why: "no path" };
  const p = expand(raw, home);
  if (!isAbsolute(p)) return { ok: false, path: raw, why: "not a full path (it starts with / or ~)" };
  const abs = resolve(p);
  const refused = bringRefused(abs, home);
  if (refused) return { ok: false, path: raw, why: `never brought: ${refused}` };
  let st;
  try {
    st = statSync(abs);
  } catch {
    return { ok: false, path: raw, why: "not there" };
  }
  if (st.isFile()) {
    if (st.size > BRING_LIMITS.bytes) return { ok: false, path: raw, why: `too big (over ${BRING_LIMITS.bytes / 1024 / 1024} MB)` };
    return { ok: true, item: { path: abs, name: basename(abs), kind: "file", bytes: st.size, at: Math.round(st.mtimeMs) } };
  }
  if (st.isDirectory()) {
    const w = walk(abs, home);
    if (w.over) return { ok: false, path: raw, why: `too big (over ${BRING_LIMITS.bytes / 1024 / 1024} MB or ${BRING_LIMITS.filesPerDir} files)` };
    if (!w.files.length) return { ok: false, path: raw, why: "an empty folder (or only files that never go)" };
    return { ok: true, item: { path: abs, name: `${basename(abs)}.tar`, kind: "dir", bytes: w.bytes, files: w.files.length, at: w.at } };
  }
  return { ok: false, path: raw, why: "not a file or folder" };
}

/** One looked-at path's bytes for the home: the file, or the folder as a tar (its own name at the top). */
export function bringPack(path: string, o: { home?: string } = {}): { name: string; bytes: Uint8Array } {
  const home = o.home ?? homedir();
  const look = bringLook(path, { home });
  if (!look.ok) throw new Error(`${look.path}: ${look.why}`);
  const it = look.item;
  if (it.kind === "file") return { name: it.name, bytes: new Uint8Array(readFileSync(it.path)) };
  const w = walk(it.path, home);
  const top = basename(it.path);
  const tmp = mkdtempSync(join(tmpdir(), "ducter-bring-"));
  try {
    const list = join(tmp, "files");
    writeFileSync(list, w.files.map((f) => join(top, f)).join("\n") + "\n");
    const out = join(tmp, "out.tar");
    // The system's own tar (macOS bsdtar, GNU tar, Windows 10+ tar.exe): -T reads the list, so
    // only the files that go are in it.
    const r = spawnSync("tar", ["-cf", out, "-C", dirname(it.path), "-T", list], { encoding: "utf8", timeout: 120_000 });
    if (r.status !== 0) throw new Error(`tar failed: ${(r.stderr || r.error?.message || "").trim().slice(0, 200)}`);
    return { name: it.name, bytes: new Uint8Array(readFileSync(out)) };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** The ops a computer answers for the home (worker-host, and the home's own local call). */
export const bringOps = {
  files_look: (a: { paths?: unknown }) => ({ looks: (Array.isArray(a.paths) ? a.paths : []).slice(0, BRING_LIMITS.paths).map((p) => bringLook(String(p))) }),
  files_pack: (a: { path?: unknown }) => {
    const f = bringPack(String(a.path ?? ""));
    return { name: f.name, data: Buffer.from(f.bytes).toString("base64") };
  },
};
