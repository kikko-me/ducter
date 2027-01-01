// D690 (#280): the one line to run on a computer whose Ducter can't be updated from here, and which
// computers the one 更新 can update itself (Batch C: a row speaks only when it differs from the
// hero). The Mac's twin is devupdate.go's updateLine / updateFromHere / installerLines.
import type { DeviceView } from "@ducter/protocol";
import { behind } from "./format.ts";

export const UPDATE_LINE_SH = "curl -fsSL https://ducter.ai/install.sh | sh";
export const UPDATE_LINE_PS1 = `powershell -NoProfile -Command "irm https://ducter.ai/install.ps1 | iex"`;
export const UPDATE_LINE_GIT = "git pull";
export const UPDATE_LINE_IMAGE = "docker compose pull && docker compose up -d --force-recreate";
export const isWin = (dv: DeviceView) => /^win/i.test(dv.platform ?? "");

export function updateLine(dv: DeviceView): string {
  const u = dv.update;
  if (!u) return "";
  if (u.how === "manual" || (u.how === "source" && isWin(dv))) return isWin(dv) ? UPDATE_LINE_PS1 : UPDATE_LINE_SH;
  if (u.how === "source") return UPDATE_LINE_GIT;
  if (u.how === "image") return UPDATE_LINE_IMAGE;
  if (u.how === "app") return UPDATE_LINE_SH;
  return "";
}

/** The hero's one 更新 updates this computer: how self awake, or an app that asks its app from here. */
export function updatableFromHere(dv: DeviceView): boolean {
  if (!behind(dv.update)) return false;
  const u = dv.update!;
  if (dv.state !== "awake") return false;
  return u.how === "self" || (u.how === "app" && !!u.fromHere);
}

/** D1232: a Ducter in a container with an updater beside it: it updates itself at night, so
 *  nothing is owed (its own card says when it last looked) until some nights went by without. */
export const updatesAtNight = (dv: DeviceView): boolean => !!dv.update?.nightly && !dv.update.nightly.missed;

/** Why a computer that is behind can't be updated from here, as a key ("" when it has none to share):
 *  app (an older Mac app), image (a container: a new image), newimage (D1300: one that updates itself, but not to this version) or manual (too old; a Windows checkout reporting source counts as manual). */
function cantHow(dv: DeviceView): "app" | "image" | "newimage" | "manual" | "" {
  const u = dv.update;
  if (!u) return "";
  if (u.how === "image" && u.newImage) return "newimage";
  if (u.how === "app" || u.how === "image") return u.how;
  if (u.how === "manual" || (u.how === "source" && isWin(dv))) return "manual";
  return "";
}

/** The computers that can't be updated from here, one entry per distinct line to run (Batch C: one block).
 *  D851: `why` is the key that says, once for all of them, why they can't be updated from here,
 *  when the reason is the same for every one (devup.how.{app,image,newimage,manual}.{one,many}); the block says it in
 *  place of 在…上各运行一次, so the why is never dropped and never said per computer. */
export function installerLines(devices: DeviceView[]): { line: string; names: string[]; why: string }[] {
  const out: { line: string; names: string[]; hows: string[]; why: string }[] = [];
  for (const dv of devices) {
    if (!behind(dv.update) || updatableFromHere(dv) || dv.update?.nightly) continue; // nightly: its own card says it
    const line = updateLine(dv);
    if (!line) continue;
    const g = out.find((x) => x.line === line);
    if (g) g.names.push(dv.name), g.hows.push(cantHow(dv));
    else out.push({ line, names: [dv.name], hows: [cantHow(dv)], why: "" });
  }
  return out.map(({ line, names, hows }) => {
    const how = hows[0] ?? "";
    const why = how && hows.every((h) => h === how) ? `devup.how.${how}.${names.length === 1 ? "one" : "many"}` : "";
    return { line, names, why };
  });
}
