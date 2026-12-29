// D-PENDING-UPDATER (design/box.md "Updating itself at night"): what the updater beside Ducter's container
// (Watchtower) asks through `ducter updater look|ready`, its hooks in the image. Loopback only.
export const UPDATER_PATH = "/updater";
/** The exit code Watchtower reads as "skip this container this time". */
export const EXIT_NOT_NOW = 75;

/** look: it came by. ready: it has a new version and is about to stop this container. */
export type UpdaterAsk = "look" | "ready";
export type UpdaterAnswer = { ok: true } | { ok: false; busy: RestWhy[] };

/** What a restart would cut or disturb right now. */
export type RestWhy = "task" | "background" | "partner" | "person" | "terminal" | "browser" | "call" | "update" | "move" | "critical";

/** On the home's card: the updater was here in the last days. */
export interface NightUpdater {
  /** ISO, when it last looked. */
  lookedAt: string;
  /** A newer version has been out for this many of its nights and isn't here: the card shows the line again. */
  missed?: { nights: number; why: "busy" | "other" };
}
