#!/bin/bash
# Runs Ducter's container image for real (design/box.md): scripts/ci/image-check.sh <image>
# Needs Docker and sudo (it makes folders of other owners). Used by ci.yml and before release.yml pushes.
set -euo pipefail # so never `| grep -q`: it hangs up early, and the command before it counts as failed
image=$1
work=$(mktemp -d)
name=ducter-image-check
port=17777
trap 'docker rm -f $name >/dev/null 2>&1 || true; sudo rm -rf "$work"' EXIT

fail() { echo "::error::image check: $1"; docker logs $name 2>&1 | tail -40 || true; exit 1; }
ok() { echo "ok: $1"; }
start() { # <folder> [docker flags…]
  local dir=$1; shift
  docker rm -f $name >/dev/null 2>&1 || true
  docker run -d --name $name -p $port:7777 -e DUCTER_MEMORY=off -v "$dir:/data" "$@" "$image" >/dev/null
  for _ in $(seq 90); do
    [ "$(docker inspect -f '{{.State.Health.Status}}' $name)" = healthy ] && return
    [ "$(docker inspect -f '{{.State.Running}}' $name)" = true ] || break
    sleep 1
  done
  fail "not healthy in 90 s ($dir)"
}
# The code comes right after "ready", a moment after /health answers.
code() {
  for _ in $(seq 30); do
    docker logs $name 2>&1 | grep -oE '\b[A-Z2-9]{4}-[A-Z2-9]{4}\b' | tail -1 | grep . && return
    sleep 1
  done
  return 1
}
owned() { # <folder> <uid:gid>: every file in it is theirs
  local other
  other=$(sudo find "$1" ! \( -uid "${2%:*}" -gid "${2#*:}" \) | head -5)
  [ -z "$other" ] || fail "not owned by $2: $other"
  sudo test -d "$1/.ducter" || fail "no .ducter in $1"
}

# 1. The three owners. `docker exec` (root, by Docker's default) must leave nothing of root's either.
case_of() { # <what> <folder> <uid:gid> [docker flags…]
  local what=$1 dir=$2 who=$3; shift 3
  start "$dir" "$@"
  code >/dev/null || fail "$what: no code in the log"
  docker exec $name ducter pair >/dev/null || fail "$what: ducter pair"
  docker exec $name ducter doctor >"$work/doctor" 2>&1 || true
  ! grep -E '\bsudo\b|\bapt\b|apt-get|service install' "$work/doctor" || fail "$what: doctor says a line that can't be run here"
  grep -q "Checking this server" "$work/doctor" || fail "$what: doctor didn't run"
  # ssh stops at once for a user id with no name, and must look in /data/.ssh.
  docker exec -u "$who" $name ssh -G example.com | grep '/data/.ssh/known_hosts' >/dev/null || fail "$what: ssh as $who"
  docker exec -u "$who" $name git ls-remote --heads https://github.com/wey-gu/ducter.git main >/dev/null || fail "$what: git"
  owned "$dir" "$who"
  ok "$what: healthy, a code, every file $who's"
}
mkdir "$work/root" "$work/other" "$work/user"
sudo chown 0:0 "$work/root"
sudo chown 1234:1234 "$work/other"
sudo chown 4321:4321 "$work/user"
case_of "an empty folder of root's" "$work/root" 1000:1000
case_of "a folder of user 1234" "$work/other" 1234:1234 --read-only --tmpfs /tmp
case_of "user: set" "$work/user" 4321:4321 --user 4321:4321

# Ducter's own browser: one tap's worth of setup (it downloads Chrome into /data), then a real page's title.
# Docker's own defaults: no rights added, its seccomp profile, 64 MB of shared memory.
browser() { # <what>
  docker exec $name ducter browser check --json >"$work/page" || fail "$1: Ducter's browser: $(cat "$work/page")"
  jq -e '.ok and .title == "Example Domain"' "$work/page" >/dev/null || fail "$1: not the page: $(cat "$work/page")"
}
adds() { # <what>
  # It asks first, and says what isn't checked: nothing is turned on by the plain word.
  if docker exec $name ducter ability add browser >"$work/add" 2>&1; then fail "$1: the browser was turned on without asking"; fi
  grep -q experimental "$work/add" && grep -q -- --anyway "$work/add" || fail "$1: what it asks: $(cat "$work/add")"
  docker exec $name ducter ability add browser --anyway >"$work/add" 2>&1 || fail "$1: ducter ability add browser: $(cat "$work/add")"
  browser "$1"
}
adds "user: set"
owned "$work/user" 4321:4321
start "$work/other" --read-only --tmpfs /tmp
adds "user 1234, read-only"
# A container killed with Chrome open leaves its lock on the profile; the next one is another computer to Chrome.
lock="$work/other/.ducter/browser-profiles/default/SingletonLock"
sudo ln -sfn gone-by-now-7 "$lock" && sudo chown -h 1234:1234 "$lock"
start "$work/other" --read-only --tmpfs /tmp
browser "a new container on the same folder"
ok "Ducter's browser opens a page, with user: set, read-only, and in the next container"

# What a page that has broken out of Chrome could reach: escape.py is started as Chrome is, and tries it all.
sudo mkdir -p "$work/other/probe" "$work/other/.claude"
sudo cp "$(dirname "$0")/escape.py" "$work/other/probe/chrome"
echo not-a-real-key | sudo tee "$work/other/.claude/secret" >/dev/null
sudo chown -R 1234:1234 "$work/other/probe" "$work/other/.claude"
start "$work/other" --read-only --tmpfs /tmp -e DUCTER_CHROME=/data/probe/chrome
docker exec -d $name ducter hold /data/.ducter/holders-home/check # the program that keeps sessions listens too
sleep 5
docker exec $name ducter browser check --json >/dev/null 2>&1 || true # it isn't Chrome: only that it was started counts
sudo cat "$work/other/.ducter/browser-profiles/default/escape" >"$work/escape" || fail "the stand-in for Chrome never ran"
[ "$(tail -1 "$work/escape")" = end ] || fail "the stand-in for Chrome didn't finish: $(tail -3 "$work/escape")"
if grep ^OPEN "$work/escape"; then fail "a page that breaks out of Chrome gets at the above"; fi
grep "^held port .* takes a socket" "$work/escape" >/dev/null || fail "nothing else of Ducter's was listening to try"
[ "$(grep -c ^held "$work/escape")" -gt 100 ] || fail "too few tries: $(cat "$work/escape")"
# The port's own lock, without the fence's help: a caller in the container without the key is a stranger.
[ "$(docker exec $name curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:7777/devices/online)" = 401 ] || fail "a caller without the key is let in"
docker exec $name ducter status >/dev/null || fail "ducter status"
[ -z "$(docker exec $name sh -c 'cat /proc/[0-9]*/cmdline' 2>/dev/null | tr '\0' ' ' | grep -F "$(sudo cat "$work/other/.ducter/local-key")" || true)" ] || fail "the key is on a command line"
ok "nothing of Ducter's is open to a page that breaks out ($(grep -c ^held "$work/escape") tries)"

# 2. A folder it can't write: one line with the fix, and nobody's files change hands.
mkdir "$work/shut" && echo mine >"$work/shut/mine" && sudo chown -R 0:0 "$work/shut" && sudo chmod 755 "$work/shut"
docker rm -f $name >/dev/null
if docker run --name $name -v "$work/shut:/data" "$image" >"$work/said" 2>&1; then fail "started on a folder it can't write"; fi
grep -q "chown ducter -R 1000:1000 /data" "$work/said" || fail "no fixing line: $(cat "$work/said")"
[ "$(wc -l <"$work/said")" = 1 ] || fail "more than one line: $(cat "$work/said")"
[ "$(sudo stat -c %u "$work/shut/mine")" = 0 ] || fail "it changed the owner of someone's file"
ok "a folder it can't write is one line"

# 3. A replaced container is the same Ducter: the device still connected, so no code; no question asked.
start "$work/root"
token=$(curl -fsS -H 'content-type: application/json' -d "{\"code\":\"$(code)\",\"name\":\"check\"}" http://127.0.0.1:$port/pair | jq -er .token)
# Only the container itself needs no code: what comes through the published port is a stranger.
answer() { curl -s -o /dev/null -w '%{http_code}' "$@" http://127.0.0.1:$port/nothing-here; }
[ "$(answer)" = 401 ] || fail "someone without a code isn't turned away"
[ "$(answer -H "authorization: Bearer $token")" != 401 ] || fail "the connected device isn't let in"
from=$(date +%s)
docker stop -t 30 $name >/dev/null
took=$(($(date +%s) - from))
[ "$took" -lt 10 ] || fail "took $took s to stop"
[ "$(docker inspect -f '{{.State.ExitCode}}' $name)" != 137 ] || fail "killed, not stopped"
ok "stopped in $took s"
docker rm $name >/dev/null
start "$work/root"
for _ in $(seq 30); do docker logs $name 2>&1 | grep "is ready" >/dev/null && break; sleep 1; done
docker logs $name 2>&1 | grep "is ready" >/dev/null || fail "the new container never says ready"
if docker logs $name 2>&1 | grep -E '\b[A-Z2-9]{4}-[A-Z2-9]{4}\b' >/dev/null; then fail "the new container forgot its device"; fi
docker exec $name ducter devices | grep check >/dev/null || fail "the device is gone after a new container"
ok "a new container on the same folder is the same Ducter"

# 4. It knows that it updates itself (image-update-check.sh has it do so).
docker exec $name ducter update --check --json | jq -e '.devices[0].how == "self"' >/dev/null || fail "ducter update doesn't know it can in this image"
ok "updates itself"

# 5. What an updater beside it runs (design/box.md "The updater beside it"), as it runs it: the image's own labels, through sh.
label() { docker inspect -f "{{index .Config.Labels \"com.centurylinklabs.watchtower.$1\"}}" $name; }
[ "$(label scope) $(label enable) $(label lifecycle.pre-update-timeout)" = "ducter true 1" ] || fail "the container doesn't carry the updater's labels"
hook() { docker exec $name sh -c "$(label "lifecycle.$1")" 2>&1; }
hook pre-check >/dev/null || fail "the updater's look: $(hook pre-check)"
hook pre-update >"$work/hook" || fail "an idle Ducter says no: $(cat "$work/hook")"
docker exec -d $name ducter say hello # somebody talks: not now, exactly 75
sleep 3
code=0; hook pre-update >"$work/hook" || code=$?
[ "$code" = 75 ] || fail "somebody just talked, and the answer is $code: $(cat "$work/hook")"
# A program that only took the name of the one that holds a dying Ducter up changes nothing.
fake="import ctypes, time; ctypes.CDLL(None).prctl(15, b'ducter-held', 0, 0, 0); time.sleep(60)"
docker exec -d $name python3 -c "$fake"
sleep 1
docker exec $name pgrep -x ducter-held >/dev/null || fail "no program of that name to try with"
code=0; docker exec -e DUCTER_PORT=1 $name sh -c "$(label lifecycle.pre-update)" >/dev/null 2>&1 || code=$?
[ "$code" = 75 ] || fail "a Ducter that doesn't answer is $code, not 75"
owned "$work/root" 1000:1000
ok "an updater is told go when idle, not now when not, and leaves no files of root's"

# 6. A Ducter that dies again and again (docker/keep.py): the container stays up and says so, and the next version may go in.
docker rm -f $name >/dev/null
mkdir "$work/dies"
printf '#!/bin/sh\nsetsid sleep 9999 &\nsleep 0.2\nexit 9\n' >"$work/dying" && chmod 755 "$work/dying"
docker run -d --name $name -p $port:7777 -v "$work/dies:/data" -v "$work/dying:/usr/local/lib/ducter/ducter:ro" --read-only --restart unless-stopped \
  --health-start-period 1s --health-interval 1s --health-retries 2 "$image" >/dev/null
for _ in $(seq 30); do [ "$(docker inspect -f '{{.State.Health.Status}}' $name)" = unhealthy ] && docker exec $name pgrep -x ducter-held >/dev/null && break; sleep 1; done
[ "$(docker inspect -f '{{.State.Health.Status}} {{.State.Running}} {{.RestartCount}}' $name)" = "unhealthy true 0" ] || fail "a dying Ducter: $(docker inspect -f '{{json .State}}' $name)"
curl -s http://127.0.0.1:$port/ | grep -- '--force-recreate' >/dev/null || fail "no page with the line"
[ "$(docker logs $name 2>&1 | grep -c 'exit 9')" = 3 ] || fail "not three deaths in the log"
# Whoever fills its port has no say in the answer.
python3 -c 'import socket, sys, time
s = [socket.create_connection(("127.0.0.1", int(sys.argv[1]))) for _ in range(64)]
time.sleep(60)' $port & slow=$!
sleep 1
from=$(date +%s)
hook pre-check >/dev/null && hook pre-update >/dev/null || fail "the next version may not go in"
[ $(($(date +%s) - from)) -lt 5 ] || fail "slow connections hold the answer up"
kill $slow; wait $slow 2>/dev/null || true
if docker exec $name pgrep -x sleep >/dev/null; then fail "what a dead Ducter left running still runs"; fi
docker exec $name ps -o user= -C ducter-held | grep ducter >/dev/null || fail "the page isn't served as the folder's owner"
[ -z "$(sudo find "$work/dies" -type f)" ] || fail "it wrote into the folder"
from=$(date +%s)
docker stop -t 30 $name >/dev/null
[ $(($(date +%s) - from)) -lt 10 ] || fail "held, and slow to stop"
ok "a Ducter that keeps dying is held up, says so, and can be replaced"
