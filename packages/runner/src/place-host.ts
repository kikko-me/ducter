// D1163: everything the runner asks of the computer a task works on, done on that computer. The home
// runs these itself; a worker runs the same ones for the home (worker-host.ts), and remote.ts is the
// wire between. A new operation goes here once: place-host.test.ts asks both ways and fails on one
// that has no case, or that answers differently.
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { HarnessPort } from "@ducter/protocol/src/internal.ts";
import { branchRules } from "./branch-name.ts";
import { browserSidecar, type BrowserOptions } from "./browser.ts";
import { carryHost, type CarryHostOptions } from "./carry-host.ts";
import { cloneTarget, pushFromClone } from "./clone-push.ts";
import { pushTarget } from "./one-push.ts";
import { ownBranchAt } from "@ducter/protocol/src/untrusted.ts";
import { copiesBack, madeHere } from "./copy-tidy.ts";
import { checkEvidence } from "./evidence.ts";
import type { FolderStore } from "./folder.ts";
import { archiveWorktree, branchChanges, copyFacts, mergeTaskBranch, openDraftPr, pushForMove, remoteBranchAt } from "./integrate.ts";
import type { Limit } from "./long-git.ts";
import { expandHome, planMove, planPlace, provisionPlace, withOwnCopy } from "./places.ts";
import type { PlaceOps } from "./remote.ts";
import { scratchSizes } from "./scratch-size.ts";
import { tidyScratch } from "./scratch-tidy.ts";
import { readShown, ShownFail } from "./shown.ts";
import { tidyHere } from "./tidy-here.ts";
import { WbFail, wbErrorOf, wbHost } from "./workbench.ts";

export interface PlaceHostOptions {
  dataDir: string;
  harness: HarnessPort;
  folders: FolderStore;
  gh?: string;
  /** How long a merge or a push may take here (long-git.ts): a worker's fits the home's wait for its answer. */
  limit?: () => Limit;
  /** This computer's own copy of a repository, for a place that says to clone it (D1127). */
  ownCopy: Parameters<typeof withOwnCopy>[1];
  browser?: BrowserOptions;
  /** Where this computer's agents keep their sessions (carry-host.ts). */
  agents?: Pick<CarryHostOptions, "homeOf" | "env" | "home">;
}

/** `going`: a long step says it is getting somewhere (D1127). */
export type PlaceHost = Omit<PlaceOps, "device" | "provision"> & { provision(r: Parameters<PlaceOps["provision"]>[0], going?: () => void): ReturnType<PlaceOps["provision"]> };

export function createPlaceHost(o: PlaceHostOptions): PlaceHost {
  const { dataDir, folders } = o;
  const gh = o.gh ? { gh: o.gh } : {};
  const limit = () => (o.limit ? { limit: o.limit() } : {});
  const bench = wbHost({ dataDir, folders });
  /** Every no of the workbench is a WbFail, whatever went wrong under it. */
  const asWb = (err: unknown) => {
    const { error, message } = wbErrorOf(err);
    return Promise.reject(err instanceof WbFail ? err : new WbFail(error, message));
  };
  return {
    async plan(at, id, title, move) {
      const place = await withOwnCopy(at, o.ownCopy);
      return move ? planMove(place!, id, title, dataDir, move) : planPlace(place, id, title, dataDir);
    },
    provision: (r, going) => provisionPlace({ ...r, dataDir: r.dataDir ?? dataDir }, going),
    harness: o.harness,
    merge: (place, how) => mergeTaskBranch(place, { ...gh, ...how, ...limit() }),
    openPr: (place, pr) => openDraftPr(place, { ...gh, ...pr, ...limit() }),
    push: (place, how) => pushForMove(place, { ...how, ...limit() }),
    async clonePush(taskId, at, pr, to, first) {
      if (!/^[A-Za-z0-9_-]+$/.test(taskId)) return { ok: false, message: "That isn't a task of this computer's: nothing was pushed." };
      return pushFromClone(at, { scratch: join(dataDir, "scratch", taskId), ...(pr ? { pr: {} } : {}), ...(to ? { to } : {}), ...(first ? { first } : {}), ...gh, ...limit() });
    },
    // D1277: from the clone the question named when the task has no such branch of its own.
    pushTarget: (taskId, place, at) => {
      if (place.kind === "repo" && place.branch && (!at || ownBranchAt(place, at))) return pushTarget(place.worktree && existsSync(place.worktree) ? place.worktree : expandHome(place.repoPath));
      return at && /^[A-Za-z0-9_-]+$/.test(taskId) ? cloneTarget(at, join(dataDir, "scratch", taskId)) : Promise.resolve(undefined);
    },
    remoteBranch: (place, branch) => remoteBranchAt(place, branch),
    evidence: (place, cwd, evidence) => checkEvidence(place, cwd, evidence),
    changes: (place) => branchChanges(place),
    archive: (place, how) => archiveWorktree(place, dataDir, how),
    copyFacts: (place, brief) => copyFacts(place, dataDir, brief),
    copiesTidy: (a) => tidyHere(dataDir, a),
    copiesBack: (taskId) => copiesBack(dataDir, taskId),
    made: (a) => madeHere(dataDir, a),
    scratchSizes: (min) => scratchSizes(dataDir, min),
    scratchTidy: async (taskId, since, idleMs) => tidyScratch(dataDir, taskId, since, undefined, idleMs),
    branchRules: async (place) => (place.kind === "repo" ? branchRules(expandHome(place.repoPath)) : undefined),
    folder: {
      prepare: (id, f) => folders.prepare(id, f),
      async finish(id) {
        folders.finish(id);
        folders.sweep();
      },
      changes: (id, how) => folders.changes(id, how),
      undo: (id, how) => folders.undo(id, how),
      keep: async (id) => folders.keep(id),
    },
    carry: carryHost({ dataDir, sessions: !!o.harness.nativeSessions, ...o.agents }),
    async shown(a) {
      try {
        return readShown(a, { dataDir });
      } catch (err) {
        throw err instanceof ShownFail ? err : new ShownFail("failed", err instanceof Error ? err.message : String(err));
      }
    },
    browser: (input) => browserSidecar(input, o.browser ?? {}),
    wb: (a) => bench.op(a).catch(asWb),
    wbFetch: (a) => bench.fetch(a).catch(asWb),
  };
}
