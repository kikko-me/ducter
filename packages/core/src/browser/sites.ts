// 已登录的网站 / Signed-in sites in Ducter's browser (D151). The list is the sites the user signed
// in to through a live view (kept beside the profile in <profile>.sites.json), with how many
// cookies the browser still holds for each. Cookie values never leave the browser: only counts.
// 退出 / Sign out clears one site's cookies and stored data; 全部清掉 / Clear all clears every
// site's (the profile itself stays).
//
// D-PENDING-CHROME: one state per site per computer's browser, in the same file. "Signed in" is a
// claim until it was seen: 好了 / Done, or cookies left by a visit, only say the person was there
// (`signedInAt`); it is signed in once a task back on the page saw their account (`seenAt`).
// `refused` is the site turning this browser away after the person had their turn at it, and never
// takes the place of an account that was seen: that task's own cards say the rest. Read by the offer to go on in the person's own
// Chrome, by browser_open and by this list. Rows from before have no `seenAt`: not known.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { profileRoot } from "@ducter/protocol/src/browser-profile.ts";
import { sharedSuffix } from "@ducter/protocol/src/saved.ts";
import type { SiteView } from "@ducter/protocol";
import type { BrowserHost } from "./host.ts";

/**
 * The site a host belongs to ("accounts.google.com" → "google.com", "bbc.co.uk" stays): one label
 * under a name many owners share, a country's (co.uk) or a host that hands subdomains to anyone
 * ("me.github.io" and "you.github.io" are two sites).
 */
export function siteOf(host: string): string {
  const h = host.replace(/^\.+/, "").replace(/^www\./, "").toLowerCase();
  if (/^[\d.]+$/.test(h) || !h.includes(".")) return h;
  const parts = h.split(".");
  for (let i = 0; i < parts.length - 1; i++) if (sharedSuffix(parts.slice(i).join("."))) return parts.slice(Math.max(0, i - 1)).join(".");
  return parts.slice(-2).join(".");
}

const fileFor = (dataDir: string, profile: string) => join(profileRoot(dataDir), `${profile}.sites.json`);

export interface SiteRow {
  site: string;
  /** When the person was last there themselves (they said they signed in, or a visit left cookies). */
  signedInAt?: string;
  /** When a task last saw their account on the page. */
  seenAt?: string;
  /** The site turned this browser away: when, by what, and which browser it was (host.ts mark). */
  refused?: { at: string; by: "address" | "task"; browser?: string };
}
export type SiteState = "seen" | "said" | "refused" | "unknown";

/** A refusal is about one browser at one address in one time: it is asked again after this long. */
export const REFUSED_FOR_MS = 30 * 24 * 60 * 60_000;

/** A row's state now, for the browser as it is now (`browser`: its mark; a changed one starts over). */
export function stateOf(r: SiteRow | undefined, browser?: string, now = Date.now()): SiteState {
  if (!r) return "unknown";
  if (r.seenAt) return "seen";
  const f = r.refused;
  if (f && now - Date.parse(f.at) < REFUSED_FOR_MS && (!f.browser || !browser || f.browser === browser)) return "refused";
  return r.signedInAt ? "said" : "unknown";
}

/**
 * The address of a page that says "not in this browser": Google's own, whatever language it is in.
 * Like an "are you human" frame (page.ts humanCheck), known by its address and never by its words.
 */
export function refusalAt(url: string | undefined): boolean {
  try {
    const u = new URL(url ?? "");
    return u.hostname === "accounts.google.com" && /\/signin\/rejected(\/|$)/.test(u.pathname);
  } catch {
    return false;
  }
}

export function readSites(dataDir: string, profile: string): SiteRow[] {
  const p = fileFor(dataDir, profile);
  if (!existsSync(p)) return [];
  try {
    const j = JSON.parse(readFileSync(p, "utf8"));
    return Array.isArray(j) ? j.filter((x) => typeof x?.site === "string" && (typeof x?.signedInAt === "string" || typeof x?.refused?.at === "string")) : [];
  } catch {
    return [];
  }
}

function writeSites(dataDir: string, profile: string, rows: SiteRow[]) {
  const p = fileFor(dataDir, profile);
  if (!rows.length) return rmSync(p, { force: true });
  mkdirSync(profileRoot(dataDir), { recursive: true, mode: 0o700 });
  const tmp = `${p}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(rows, null, 2) + "\n", { mode: 0o600 });
  renameSync(tmp, p);
}

const change = (dataDir: string, profile: string, host: string, fn: (r: SiteRow) => SiteRow | undefined) => {
  const site = siteOf(host);
  const rows = readSites(dataDir, profile);
  const next = fn(rows.find((r) => r.site === site) ?? { site });
  writeSites(dataDir, profile, [...(next && (next.signedInAt || next.refused) ? [next] : []), ...rows.filter((r) => r.site !== site)]);
};

/** The person was at a site in a live view (好了 / Done, or cookies more than before): not yet seen signed in. */
export const rememberSite = (dataDir: string, profile: string, host: string, at = new Date()): void => change(dataDir, profile, host, (r) => ({ ...r, signedInAt: at.toISOString() }));

/** A task back on the page saw their account: signed in, and no longer turned away. */
export const siteSeen = (dataDir: string, profile: string, host: string, at = new Date()): void =>
  change(dataDir, profile, host, ({ refused: _r, ...r }) => ({ ...r, signedInAt: r.signedInAt ?? at.toISOString(), seenAt: at.toISOString() }));

/** The site turned this browser away, after a step of the person's there. An account seen there stands. */
export const siteRefused = (dataDir: string, profile: string, host: string, by: "address" | "task", browser?: string, at = new Date()): void =>
  change(dataDir, profile, host, (r) => (r.seenAt ? r : { ...r, refused: { at: at.toISOString(), by, ...(browser ? { browser } : {}) } }));

/** 还是在这里试 / Try here anyway: the person wants it tried again. */
export const forgetRefusal = (dataDir: string, profile: string, host: string): void => change(dataDir, profile, host, ({ refused: _r, ...r }) => r);

export const siteStateOf = (dataDir: string, profile: string, host: string, browser?: string): SiteState => stateOf(readSites(dataDir, profile).find((r) => r.site === siteOf(host)), browser);

type Cookie = { name: string; domain: string; path: string };

async function cookies(host: BrowserHost, profile: string): Promise<Cookie[]> {
  const b = await host.ensure(profile);
  const r = await b.cdp.send("Storage.getCookies", {});
  return Array.isArray(r?.cookies) ? r.cookies : [];
}

const stateFor = (s: SiteState): Pick<SiteView, "state"> => (s === "seen" || s === "refused" ? { state: s } : {});

export interface Sites {
  list(profile: string): Promise<SiteView[]>;
  signOut(profile: string, site: string): Promise<number>;
  clearAll(profile: string): Promise<void>;
}

export function createSites(host: BrowserHost): Sites {
  const dataDir = host.dataDir;
  return {
    async list(profile) {
      const rows = readSites(dataDir, profile);
      if (!rows.length) return [];
      const all = await cookies(host, profile).catch(() => [] as Cookie[]);
      const mark = host.mark?.(profile);
      return rows.map((r) => ({ site: r.site, signedInAt: r.signedInAt ?? r.refused!.at, cookies: all.filter((c) => siteOf(c.domain) === r.site).length, ...stateFor(stateOf(r, mark)) }));
    },
    async signOut(profile, site) {
      const s = siteOf(site);
      const b = await host.ensure(profile);
      const all = await cookies(host, profile);
      const mine = all.filter((c) => siteOf(c.domain) === s);
      // Network.deleteCookies needs a page: a throwaway blank one.
      const { targetId } = await b.cdp.send("Target.createTarget", { url: "about:blank" });
      try {
        const { sessionId } = await b.cdp.send("Target.attachToTarget", { targetId, flatten: true });
        for (const c of mine) await b.cdp.send("Network.deleteCookies", { name: c.name, domain: c.domain, path: c.path }, sessionId).catch(() => {});
      } finally {
        await b.cdp.send("Target.closeTarget", { targetId }).catch(() => {});
      }
      for (const origin of [`https://${s}`, `https://www.${s}`])
        await b.cdp.send("Storage.clearDataForOrigin", { origin, storageTypes: "all" }).catch(() => {});
      writeSites(dataDir, profile, readSites(dataDir, profile).filter((r) => r.site !== s));
      return mine.length;
    },
    async clearAll(profile) {
      const b = await host.ensure(profile);
      await b.cdp.send("Storage.clearCookies", {});
      for (const r of readSites(dataDir, profile))
        for (const origin of [`https://${r.site}`, `https://www.${r.site}`])
          await b.cdp.send("Storage.clearDataForOrigin", { origin, storageTypes: "all" }).catch(() => {});
      writeSites(dataDir, profile, []);
    },
  };
}
