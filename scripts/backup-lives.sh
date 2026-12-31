#!/bin/sh
# Many made-up lives over the real backup engine (packages/core/test/backup-life.ts, D1212), in parts side by side:
#   scripts/backup-lives.sh [first seed] [parts] [lives in each]     about a minute with the numbers below
# A life that breaks a rule prints its seed and the fewest steps that do the same: that becomes a test in ONCE.
cd "$(dirname "$0")/.." || exit 1
from=${1:-1000} parts=${2:-3} each=${3:-20}
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
# Nothing of this computer's own on the way: a real gh or agent under a made-up HOME asks the person's keychain.
mkdir "$out/bin" && ln -s "$(command -v bun)" "$out/bin/bun" || exit 1
export PATH="$out/bin:/usr/bin:/bin:/usr/sbin:/sbin" DUCTER_SAVED_KEY=file
i=0
while [ $i -lt "$parts" ]; do
  mkdir -p "$out/home$i"
  (HOME="$out/home$i" DUCTER_LIVES="$((from + i * each))+$each" bun test --timeout 120000 packages/core/test/backup-life.test.ts >"$out/$i" 2>&1; echo $? >"$out/$i.end") &
  i=$((i + 1))
done
wait
bad=0
i=0
while [ $i -lt "$parts" ]; do
  [ "$(cat "$out/$i.end")" = 0 ] || { bad=1; grep -v '^(pass)' "$out/$i"; }
  i=$((i + 1))
done
[ $bad = 0 ] && echo "$((parts * each)) lives from seed $from, and every rule held"
exit $bad
