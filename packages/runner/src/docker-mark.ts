// D1303: how Ducter knows from now on that a container is a task's: the task's own `docker` says so when it makes one.
//
// 430 ended containers stood on one worker, and nothing on them said who made them, so none could ever go. A task runs its own
// shell; what Ducter can set is the environment its programs inherit (as push-gate.ts does for git and gh). A `docker` first
// on its PATH adds three labels (the task, this home, and a mark of this one start, which an image made of it can't pass on
// unnoticed, left-tidy.ts) to `docker run`, `docker create` and their `docker container …` forms, and runs the real one
// with everything else as it was. Any other command passes untouched.
//
// What this is not: complete. A container made through docker's socket (Testcontainers, kind, Compose) or by a shell that made
// its own PATH carries no label, and one without a label is never touched. Only where docker is installed, so that a task that
// looks for it is told the truth; not on Windows.
import { chmodSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { delimiter, join } from "node:path";

export const MARK_ENV = "DUCTER_CONTAINER_MARK";

const DOCKER = `#!/bin/sh
# Ducter (docker-mark.ts): a container this task makes carries its name, so Ducter can clear it once the task is long over.
here=$(cd "$(dirname "$0")" && pwd -P)
real=""
_ifs=$IFS; IFS=:
for d in $PATH; do
  [ -n "$d" ] && [ -x "$d/docker" ] && [ ! -d "$d/docker" ] || continue
  [ "$(cd "$d" && pwd -P)" = "$here" ] && continue
  real="$d/docker"; break
done
IFS=$_ifs
[ -n "$real" ] || { echo "docker: command not found" >&2; exit 127; }
case "\${${MARK_ENV}:-}" in *" "*) ;; *) exec "$real" "$@";; esac
task=\${${MARK_ENV}%% *}; home=\${${MARK_ENV}#* }
n=$#; at=global; skip=""
while [ "$n" -gt 0 ]; do
  a=$1; shift; n=$((n - 1)); add=""
  if [ -n "$skip" ]; then skip=""
  elif [ "$at" != done ]; then
    case "$at:$a" in
      global:--config|global:--context|global:-c|global:-H|global:--host|global:-l|global:--log-level|global:--tlscacert|global:--tlscert|global:--tlskey) skip=1;;
      *:-*) ;;
      global:container) at=container;;
      *:run|*:create) at=done; add=1;;
      *) at=done;;
    esac
  fi
  set -- "$@" "$a"
  [ -n "$add" ] && set -- "$@" --label "ducter.task=$task" --label "ducter.home=$home" --label "ducter.made=$(date +%s)-$$"
done
exec "$real" "$@"
`;

/** This Ducter's own mark on a container, so two on one computer never take each other's. */
export const homeMark = (dataDir: string) => {
  let at = dataDir;
  try {
    at = realpathSync(dataDir);
  } catch {}
  return createHash("sha256").update(at).digest("hex").slice(0, 12);
};

/** Writes the folder once (only what changed) and says what turns it on for this task; nothing where docker isn't. */
export function dockerMark(dataDir: string, taskId: string | undefined, path: string | null | undefined, platform: string = process.platform): Record<string, string> {
  if (!taskId || !/^[A-Za-z0-9_-]+$/.test(taskId) || platform === "win32" || !path) return {};
  const bin = join(dataDir, "docker-mark");
  const rest = path.split(delimiter).filter((d) => d && d !== bin);
  if (!Bun.which("docker", { PATH: rest.join(delimiter) })) return {};
  try {
    const p = join(bin, "docker");
    let had: string | undefined;
    try {
      had = readFileSync(p, "utf8");
    } catch {}
    if (had !== DOCKER) {
      mkdirSync(bin, { recursive: true, mode: 0o700 });
      writeFileSync(p, DOCKER, { mode: 0o755 });
    }
    chmodSync(p, 0o755);
    return { PATH: [bin, ...rest].join(delimiter), [MARK_ENV]: `${taskId} ${homeMark(dataDir)}` };
  } catch {
    return {};
  }
}
