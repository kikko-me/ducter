// D1021: 拿文件 / Bring files. A task on one of the person's computers needs files that are on
// another of them (a skill folder, a hand-over note, a git bundle): Ducter brings a copy, through
// the home, on the person's one Go. No ssh, no shared folder, no path for the person to find.
// Browser-safe: types, limits, the refusal rule and the card's words only; reading and packing are
// runner/src/bring-files.ts (on the computer that has them), the card and the delivery are
// core/src/bring-files.ts (on the home).

import type { KeyComputer } from "./key-copy.ts";
import type { MediaRef } from "./media.ts";

/** One thing to bring, as the computer that has it found it. */
export interface BringItem {
  /** The absolute path there. */
  path: string;
  /** What the task gets: the file's own name, or `<folder>.tar` for a folder. */
  name: string;
  kind: "file" | "dir";
  /** Its size there (a folder: the files that go, added up). */
  bytes: number;
  /** A folder: how many files go. */
  files?: number;
  /** D1225: when it last changed there (ms; a folder: its newest file). Absent: an older Ducter looked. */
  at?: number;
}

/**
 * The 拿文件 / Bring files card (a decision). Set only by Ducter's code (a task's bring_files),
 * never by report_to_main. No countdown and no stand-in: Go is the person's own tap. Reversible in
 * the card's sense (a copy; nothing on either computer is changed or removed), so a chat app may
 * answer it with its buttons.
 */
export interface BringFilesAsk {
  /** D1175: handed over by another task (its pass_on): whom they go to, and that task's words with them. */
  pass?: { to: string; title: string; note: string };
  from: KeyComputer;
  /** The computer the asking task runs on. */
  to: KeyComputer;
  items: BringItem[];
  /** The task's own words, one line. */
  why?: string;
  /** The card's two buttons in the person's language (BRING_WORDS), set when the card is made. */
  labels?: { go: string; hold: string };
}

/**
 * D1175: one delivery, on the receiving task's stream. The person's Go is for the files, not for one
 * try: Ducter keeps at it (a computer that sleeps, a link that drops) until they are there, over a
 * restart too, and asks nobody again. `got`: what is here already, by its path there.
 */
export interface BringDelivery {
  bringId: string;
  /** The task that gets them. */
  taskId: string;
  /** The task that asked, when another one handed them over. */
  by?: { taskId: string; title: string };
  ask: BringFilesAsk;
  state: "coming" | "here" | "stopped";
  got: { path: string; ref: MediaRef }[];
  /** ISO time it was let go. */
  since: string;
  /** D1225: held until then, gathered with what follows it (core/src/talk.ts). */
  after?: string;
  /** D1225: its files go by a standing permission, not the person's own Go for them: looked at again when they are copied. */
  standing?: true;
  /** D1225: what a task reported about the receiver's pull request, no hand-over: it waits while the receiver has a question open with the person. */
  news?: true;
  /** D1225: the one who handed it over has heard that the person stopped the receiver. */
  told?: true;
  /** D1225: what the sender had to show then: its files (computer, path, size, time) and its newest commit. */
  made?: { files?: string[]; commit?: string };
}

/** D1175: how long Ducter keeps at a delivery whose computer stays away. */
export const BRING_KEEP_MS = 48 * 60 * 60_000;

export const BRING_LIMITS = {
  /** Paths in one ask. */
  paths: 10,
  /** One file, or one folder packed (the media store's own cap for a file). */
  bytes: 50 * 1024 * 1024,
  /** All of one ask together. */
  total: 100 * 1024 * 1024,
  /** Files in one folder. */
  filesPerDir: 5000,
} as const;

/**
 * What never leaves a computer this way, whoever asks: keys and sign-ins, the agents' and Ducter's
 * own folders, password stores. A folder that holds one of these goes without it (the packer skips
 * it); a path that is one is refused. Relative to the person's home folder unless absolute; a
 * single `*` stays within one path segment.
 */
export const BRING_NEVER = [
  ".ssh",
  ".gnupg",
  ".aws",
  ".azure",
  ".kube",
  ".docker",
  ".netrc",
  ".npmrc",
  ".pypirc",
  ".git-credentials",
  ".config/gcloud",
  ".config/gh",
  ".password-store",
  "Library/Keychains",
  "Library/Cookies",
  ".ducter",
  ".claude",
  ".codex",
  ".nowledge-mem",
  ".dsh",
] as const;

/** D1175: a task's own work in Ducter's folder: `.ducter/evidence/<task>/…` and `.ducter/scratch/<task>/…`. */
const OWN_WORK = /^\.ducter\/(?:evidence|scratch)\/[^/.][^/]*(?:\/(.*))?$/;
const NEVER_INSIDE = new Set(BRING_NEVER.map((n) => n.split("/")[0]!).filter((n) => n.startsWith(".") && n !== ".config"));

/** File names that never go, wherever they are. */
export const BRING_NEVER_NAMES = [/^\.env(\..*)?$/i, /\.(pem|key|p12|pfx|keystore|jks)$/i, /^id_(rsa|ed25519|ecdsa|dsa)(\.pub)?$/i, /^credentials(\.json)?$/i] as const;

const slashes = (p: string) => p.replace(/\\/g, "/").replace(/\/+$/, "");

/** Why `abs` (an absolute path on a computer whose home folder is `home`) may not go, or undefined. */
export function bringRefused(abs: string, home: string): string | undefined {
  const p = slashes(abs);
  const h = slashes(home);
  const base = p.split("/").pop() ?? "";
  if (BRING_NEVER_NAMES.some((r) => r.test(base))) return "a key or sign-in file";
  // D1175: what a task made (its evidence, its own scratch folder) is its work, not Ducter's data;
  // an agent's or a key folder inside it still never goes.
  const made = OWN_WORK.exec(p.startsWith(`${h}/`) ? p.slice(h.length + 1) : "");
  if (made) return (made[1] ?? "").split("/").some((x) => NEVER_INSIDE.has(x)) ? "a folder with keys, sign-ins or an agent's own settings" : undefined;
  for (const n of BRING_NEVER) {
    const root = `${h}/${n}`;
    if (p === root || p.startsWith(`${root}/`)) return n.startsWith(".ducter") ? "Ducter's own data" : "a folder with keys, sign-ins or an agent's own settings";
  }
  // The home folder itself, or the root: too much to be one thing a task needs.
  if (p === h || p === "" || p === "/") return "a whole home folder or disk";
  return undefined;
}

/** True when a path inside a folder being packed is left out (the same rule, relative names too). */
export function bringSkipped(abs: string, home: string): boolean {
  return bringRefused(abs, home) !== undefined && slashes(abs) !== slashes(home);
}

const MB = 1024 * 1024;
export const bytesWords = (n: number, lang: "zh" | "en"): string => {
  if (n >= MB) return `${(n / MB).toFixed(n >= 10 * MB ? 0 : 1)} MB`;
  if (n >= 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return BRING_WORDS[lang].bytes(n);
};

/** The card's words: one place for every client and the chat apps. */
export const BRING_WORDS = {
  zh: {
    away: (name: string) => `等 ${name} 连上，文件就拿过来`,
    title: (task: string, from: string, to: string) => `把 ${from} 上的这些文件拿给「${task}」用（它在 ${to}）？`,
    note: "拿过去的是一份副本，两边的原文件都不动。",
    item: (name: string, size: string, files?: number) => (files ? `${name}（${files} 个文件，${size}）` : `${name}（${size}）`),
    bytes: (n: number) => `${n} 字节`,
    sep: "、",
    go: "拿过去",
    always: "以后这类直接做",
    hold: "先不",
    done: (n: number, to: string) => `已把 ${n} 样东西拿到 ${to}`,
    held: "没有拿",
    failed: (why: string) => `没能拿过去：${why}`,
  },
  en: {
    away: (name: string) => `The files come as soon as ${name} is back`,
    title: (task: string, from: string, to: string) => `Bring these files from ${from} for “${task}” (it runs on ${to})?`,
    note: "It gets a copy; the originals on both computers stay as they are.",
    item: (name: string, size: string, files?: number) => (files ? `${name} (${files} files, ${size})` : `${name} (${size})`),
    bytes: (n: number) => `${n} bytes`,
    sep: ", ",
    go: "Bring them",
    always: "Always do this",
    hold: "Not now",
    done: (n: number, to: string) => `Brought ${n} to ${to}`,
    held: "Not brought",
    failed: (why: string) => `Couldn't bring them: ${why}`,
  },
} as const;
