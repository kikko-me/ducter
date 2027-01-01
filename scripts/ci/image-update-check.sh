#!/bin/bash
# A Ducter in its container updates itself, for real (D1300, design/box.md "It updates itself"):
#   scripts/ci/image-update-check.sh <image>
# The image is version A. The releases are its own program with another number on it, served inside the container:
# only there does Ducter take one that isn't GitHub's. What can't be seen without Docker is here; the table of what is
# chosen when is scripts/image.test.ts's. Needs Docker, and no sudo: the folder is whoever's runs this.
set -euo pipefail
image=$1
name=${CHECK_NAME:-ducter-update-check}
port=${CHECK_PORT:-17778}
work=$(mktemp -d)
me="$(id -u):$(id -g)"
trap 'docker rm -f $name $name-helper >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
fail() { echo "::error::image update check: $1"; docker logs $name 2>&1 | tail -40 || true; exit 1; }
ok() { echo "ok: $1"; }
home=$work/home rel=$work/rel
mkdir -p "$home/projects" "$rel/files"
echo "what a task made" >"$home/projects/kept"

arch=$(docker image inspect -f '{{.Architecture}}' "$image"); [ "$arch" = amd64 ] && arch=x64
docker create --name $name "$image" >/dev/null
docker cp $name:/usr/local/lib/ducter/ducter "$work/a" >/dev/null
docker rm $name >/dev/null
chmod +w "$work/a"
a=$(docker run --rm --entrypoint /usr/local/lib/ducter/ducter "$image" --version | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -1)
as() { echo "$1${a:1}"; } # the same program under a number of the same length, which is all it takes inside a built one
release() { # <version> <program> [what it needs of the image]
  local n="ducter-$1-linux-$arch" at="$rel/releases/download/v$1"
  mkdir -p "$work/$n" "$at"
  cp "$2" "$work/$n/ducter" && chmod 755 "$work/$n/ducter"
  tar -C "$work" -I "gzip -1" -cf "$at/$n.tar.gz" "$n" && rm -r "${work:?}/$n"
  (cd "$at" && sha256sum -- *.tar.gz >SHA256SUMS.txt && echo "# ducter-image ${3:-1}" >>SHA256SUMS.txt)
}
newest() { echo "{\"tag_name\":\"v$1\",\"body\":\"\"}" >"$rel/feed"; }
good=$(as 5) dies=$(as 6) next=$(as 7) after=$(as 8) far=$(as 9)
for v in "$good" "$next" "$after" "$far"; do
  LC_ALL=C sed "s/${a//./\\.}/$v/g" "$work/a" >"$work/p"
  release "$v" "$work/p" "$([ "$v" = "$far" ] && echo 99 || echo 1)"
done
printf '#!/bin/sh\ncase "$1" in --version) echo "ducter %s" ;; doctor) echo "{\\"checks\\":[]}" ;; *) exit 9 ;; esac\n' "$dies" >"$work/p"
release "$dies" "$work/p"
cat >"$rel/serve.py" <<'PY'
import http.server, os, time
class H(http.server.SimpleHTTPRequestHandler):
    def copyfile(self, src, out):
        while (b := src.read(1 << 18)):
            out.write(b)
            if os.path.exists("/rel/slow") and self.path.endswith(".gz"): time.sleep(0.5)
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(("127.0.0.1", 17000), lambda *a: H(*a, directory="/rel")).serve_forever()
PY
newest "$good"

state() { docker inspect -f "{{$1}}" $name; }
up() { # until it answers
  for _ in $(seq 120); do [ "$(state .State.Health.Status)" = healthy ] && return; sleep 1; done
  fail "not healthy"
}
serve() { docker exec -d $name /usr/bin/python3 -I /rel/serve.py; }
start() { # [docker flags…]
  docker rm -f $name >/dev/null 2>&1 || true
  docker run -d --name $name -p "127.0.0.1:$port:7777" --restart unless-stopped --health-interval 2s -e DUCTER_MEMORY=off -e DUCTER_UPDATE_FEED=http://127.0.0.1:17000/feed \
    -e DUCTER_UPDATE_MIRROR=http://127.0.0.1:17000/releases -v "$home:/data" -v "$rel:/rel:ro" "$@" "$image" >/dev/null
  up; serve; sleep 1
}
ask() { docker exec $name ducter update --check --json 2>/dev/null | jq -r ".devices[0]$1"; }
runs() { # <version>: what runs, and what a line in the container is
  for _ in $(seq 90); do [ "$(ask .current)" = "$1" ] && break; sleep 1; done
  [ "$(ask .current)" = "$1" ] || fail "$(ask .current) runs, not $1"
  docker exec $name ducter --version | grep -F "$1" >/dev/null || fail "a line in the container is $(docker exec $name ducter --version), not $1"
}
same() { # nothing was restarted from outside, and the folder is as it was
  [ "$(state .Id) $(state .State.StartedAt) $(state .RestartCount)" = "$was" ] || fail "it isn't the same container, running on"
  [ "$(cat "$home/projects/kept")" = "what a task made" ] || fail "the tasks' folder changed"
  [ -z "$(find "$home" ! -user "${me%:*}" 2>/dev/null | head -3)" ] || fail "somebody else's files: $(find "$home" ! -user "${me%:*}" | head -3)"
}
base=$(docker run --rm --entrypoint head "$image" -1 /etc/ducter-image)
prog=$home/.ducter/program/$base

# 1. Updated from inside: another program in the same container, and the folder untouched but for it.
start --read-only --tmpfs /tmp
runs "$a"
[ "$(ask .how)" = self ] || fail "it doesn't know it can: $(ask '')"
was="$(state .Id) $(state .State.StartedAt) $(state .RestartCount)"
docker exec $name ducter update --yes >"$work/said" 2>&1 || fail "ducter update: $(cat "$work/said")"
runs "$good"; same
[ "$(ls -A "$prog/$good")" = ducter ] || fail "a mark on one that is up, and hasn't run for ten minutes: $(ls -A "$prog/$good")"
ok "$a to $good in the same container, read-only, with no second one and no socket"

# 2. One that dies: back on the one before it, said once, not chosen again after a restart.
newest "$dies"
docker exec -d $name ducter update --yes
for _ in $(seq 60); do [ -e "$prog/$dies/no" ] && break; sleep 1; done
[ -e "$prog/$dies/no" ] || fail "the one that dies isn't marked: $(ls -R "$prog")"
up; runs "$good"; same
[ "$(ask '|[.phase,.to,.reason,.rolledBack,.tried]|map(tostring)|join(" ")')" = "failed $dies health true true" ] || fail "what its card says: $(ask '')"
docker logs $name 2>&1 | grep "Going back to $good" >/dev/null || fail "the log doesn't say it went back"
docker restart $name >/dev/null; up; serve; runs "$good"
ok "$dies died three times: back on $good"

# 3. Killed in the middle of a download, and right after the new one is in place.
newest "$next"; touch "$rel/slow"
docker exec -d $name ducter update --yes
for _ in $(seq 100); do [ -s "$home/.ducter/updates/$next/ducter-$next-linux-$arch.tar.gz" ] || ls "$home/.ducter/updates/$next/" 2>/dev/null | grep tar >/dev/null && break; sleep 0.2; done
ls "$home/.ducter/updates/$next/" | grep tar >/dev/null || fail "no download to cut off"
docker kill $name >/dev/null; rm "$rel/slow"; docker start $name >/dev/null; up; serve; sleep 1
runs "$good"
[ ! -e "$prog/$next" ] || fail "half a download was put in place"
docker exec -d $name ducter update --yes
for _ in $(seq 600); do [ -e "$prog/$next" ] && break; sleep 0.1; done
docker kill $name >/dev/null
[ -x "$prog/$next/ducter" ] || fail "in place, and not whole"
docker start $name >/dev/null; up; serve; runs "$next"
ok "killed in the middle: $good; killed right after: $next"

# 4. A version that needs more than the image has: not downloaded, and the line with why.
newest "$far"
ask '' >/dev/null; sleep 2
[ "$(ask '|[.how,.newImage]|map(tostring)|join(" ")')" = "image true" ] || fail "a version for a newer image: $(ask '')"
if docker exec $name ducter update --yes >"$work/said" 2>&1; then fail "it updated to one that needs a newer image"; fi
grep -F "needs a newer image" "$work/said" >/dev/null && grep -F -- "--force-recreate" "$work/said" >/dev/null || fail "what it says: $(cat "$work/said")"
[ ! -e "$home/.ducter/updates/$far" ] && [ ! -e "$prog/$far" ] || fail "it was downloaded"
ok "a version for a newer image gets the image's line"

# 5. Root runs nothing of the folder's, whatever a task left there.
mkdir -p "$home/.local/bin" "$prog/99.0.0"
for c in tini sh env id stat ls cat awk setpriv chown getent mountpoint test curl python3 ducter; do
  printf '#!/bin/sh\n/usr/bin/id -u >>/data/ran\nexec /usr/bin/%s "$@"\n' $c >"$home/.local/bin/$c"
done
chmod 755 "$home/.local/bin"/*
echo 'output = /data/curl-was-here' >"$home/.curlrc"
ln -s /usr/bin/id "$prog/99.0.0/ducter"
ln -s /etc "$prog/98.0.0"
mkdir "$prog/97.0.0" && printf '#!/bin/sh\n/usr/bin/id -u >>/data/ran\nexit 9\n' >"$prog/97.0.0/ducter" && chmod 755 "$prog/97.0.0/ducter" && touch "$prog/97.0.0/bad"
newest "$next"
start; docker exec $name ducter status >/dev/null || fail "ducter status"
docker exec $name sh -c 'ducter updater look' >/dev/null || fail "the updater's look"
sleep 5
if [ -e "$home/ran" ] && grep -x 0 "$home/ran" >/dev/null; then fail "root ran something of the folder's"; fi
[ ! -e "$home/curl-was-here" ] || fail "the health check read the folder's .curlrc"
runs "$next"
[ "$(ask .how)" = image ] || fail "an updater looked, and its night isn't left to it"
rm -rf "$home/.local" "$home/.curlrc" "$home/ran" "$prog/99.0.0" "$prog/98.0.0" "$home/.ducter/updater.json"
ok "nothing of the folder's runs as root"

# 6. An older image, which only a person names: its own program, whatever is in the folder. A newer one that is still
# older than what is in the folder: that stays.
printf '0.0.0-a\n1\n' >"$work/mark"
start -v "$work/mark:/etc/ducter-image:ro"; runs "$a"
printf '%s\n1\n' "${a%.*}.99999" >"$work/mark"
start -v "$work/mark:/etc/ducter-image:ro"; runs "$next"
start; runs "$next"
ok "an older image counts, and a pull never goes back"

# 7. A folder no program may run in: nothing changes, and why.
newest "$after"
docker rm -f $name >/dev/null
docker run -d --name $name --health-interval 2s -e DUCTER_MEMORY=off -e DUCTER_UPDATE_FEED=http://127.0.0.1:17000/feed -e DUCTER_UPDATE_MIRROR=http://127.0.0.1:17000/releases \
  --tmpfs /data:rw,noexec,size=1500m,mode=755 -v "$rel:/rel:ro" "$image" >/dev/null
up; serve; sleep 1
if docker exec $name ducter update --yes >"$work/said" 2>&1; then fail "it updated where no program can run"; fi
grep -F -- "--force-recreate" "$work/said" >/dev/null || fail "what it says where no program can run: $(cat "$work/said")"
[ "$(ask '|[.how,.phase]|map(tostring)|join(" ")')" = "image null" ] || fail "an Update that can't work is offered: $(ask '')"
docker exec $name sh -c '[ ! -e /data/.ducter/updates ] || [ -z "$(find /data/.ducter/updates -name "*.gz")" ]' || fail "it was downloaded"
runs "$a"
ok "a folder mounted noexec says so, and $a runs on"

# 7b. A conversation a newer Ducter brought further: refused, untouched, said on the page; well again, it goes on.
rm -rf "$work/older"; mkdir "$work/older"
docker rm -f $name >/dev/null
docker run -d --name $name -p "127.0.0.1:$port:7777" --health-interval 2s -e DUCTER_MEMORY=off -v "$work/older:/data" "$image" >/dev/null
up; docker stop $name >/dev/null
schema() { python3 -c "import sqlite3,sys; d=sqlite3.connect(sys.argv[1]); v=d.execute('pragma user_version').fetchone()[0]; len(sys.argv)>2 and d.execute('pragma user_version='+sys.argv[2]); d.commit(); print(v)" "$work/older/.ducter/ducter.db" "$@"; }
v=$(schema 9999); docker start $name >/dev/null
for _ in $(seq 60); do curl -s "http://127.0.0.1:$port/" | grep "older than the one that ran here" >/dev/null && break; sleep 1; done
curl -s "http://127.0.0.1:$port/" | grep "older than the one that ran here" >/dev/null || fail "the page for a newer conversation"
docker logs $name 2>&1 | grep "nothing was changed" >/dev/null || fail "the log for a newer conversation"
[ "$(schema "$v")" = 9999 ] || fail "the conversation of a newer one was changed"
docker restart $name >/dev/null; up
ok "a conversation from a newer Ducter is left as it is"

# 8. A container that does tasks for that one: Update all takes the home first, and then it, from there.
start; runs "$next"
mkdir "$work/helper"
code=$(docker exec $name ducter pair --worker 2>&1 | grep -oE '\b[A-Z2-9]{4}-[A-Z2-9]{4}\b' | head -1) || fail "no code for a computer that does tasks"
at=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' $name)
docker run -d --name $name-helper --restart unless-stopped -e DUCTER_MEMORY=off -e DUCTER_UPDATE_FEED=http://127.0.0.1:17000/feed -e DUCTER_UPDATE_MIRROR=http://127.0.0.1:17000/releases \
  -v "$work/helper:/data" -v "$rel:/rel:ro" "$image" worker "http://$at:7777" --code "$code" >/dev/null
docker exec -d $name-helper /usr/bin/python3 -I /rel/serve.py
helper() { docker exec $name ducter update --check --json 2>/dev/null | jq -r '.devices[]|select(.home|not)|[.current,.how,.online]|map(tostring)|join(" ")'; }
for _ in $(seq 60); do [ "$(helper)" = "$a self true" ] && break; sleep 1; done
[ "$(helper)" = "$a self true" ] || { docker logs $name-helper 2>&1 | tail -20; fail "the one that does tasks: $(helper)"; }
began=$(docker inspect -f '{{.State.StartedAt}}' $name-helper)
docker exec $name ducter update --all --yes >"$work/said" 2>&1 || { docker logs $name-helper 2>&1 | tail -20; fail "ducter update --all: $(cat "$work/said")"; }
runs "$after"
for _ in $(seq 60); do [ "$(helper)" = "$after self true" ] && break; sleep 1; done
[ "$(helper)" = "$after self true" ] || { docker logs $name-helper 2>&1 | tail -20; fail "the one that does tasks is $(helper), not $after: $(cat "$work/said")"; }
[ "$(docker inspect -f '{{.State.StartedAt}}' $name-helper)" = "$began" ] || fail "its container was started again"
ok "the one that does tasks for it updates from its home, in its own container"

# 9. Its first hour with its home away (a minute here is 1.2 s): neither good nor bad meanwhile, and good once the home has taken it in.
docker rm -f $name-helper >/dev/null
helps=$(find "$work/helper/.ducter/program" -name "$after" -type d)
[ ! -e "$helps/ok" ] || fail "proven before ten minutes"
docker pause $name >/dev/null
docker run -d --name $name-helper --user "$me" --entrypoint /usr/local/lib/ducter/keep.py -e DUCTER_MEMORY=off -v "$work/helper:/data" "$image" --pace=0.02 /usr/local/lib/ducter/ducter worker >/dev/null
answers() { docker exec $name-helper python3 -Ic 'import runpy, sys; sys.argv = ["keep.py"]; print(runpy.run_path("/usr/local/lib/ducter/keep.py")["theirs"]())'; }
sleep 72
[ "$(answers)" = False ] || fail "a home that is away answers"
[ "$(docker inspect -f '{{.State.Running}}' $name-helper)" = true ] && [ "$(ls "$helps" | xargs)" = "ducter" ] || { docker logs $name-helper 2>&1 | tail -20; fail "an hour without its home: $(ls "$helps" | xargs)"; }
docker unpause $name >/dev/null
for _ in $(seq 90); do [ "$(helper)" = "$after self true" ] && break; sleep 1; done
[ "$(helper)" = "$after self true" ] || { docker logs $name-helper 2>&1 | tail -20; fail "its home is back, and it is $(helper)"; }
[ "$(answers)" = True ] || fail "its home is back, and doesn't answer"
for _ in $(seq 40); do [ -e "$helps/ok" ] && break; sleep 1; done
[ -e "$helps/ok" ] || fail "welcomed for ten minutes, and not good"
if docker logs $name-helper 2>&1 | grep -E "Going back|Starting it again"; then fail "it didn't just wait for its home"; fi
ok "an hour without its home: $after is still there, and connects"
