#!/bin/bash
# Every phase of every store on one made-up Log. Linux (it reads /proc). See README.md.
#   run.sh <work folder> <src.db> <results.jsonl> <store>...
# MODES="plain --search": without and with the search index. STEADY=1, FORGET=1 add the slow phases.
# HAWDB_LIB=<libhawdb_ffi.so> uses that library in place of the npm package's. ROUNDS (3) repeats what only reads.
set -u
here=$(cd "$(dirname "$0")" && pwd); work=$1; src=$2; out=$3; shift 3
bun=${BUN:-bun}; b="$here/bench.js"; [ -f "$b" ] || b="$here/bench.ts"
drop() { # a file out of the machine's memory, without root
  python3 - "$1" <<'P'
import os,sys
for d,_,fs in os.walk(sys.argv[1]):
    for f in fs:
        try:
            fd=os.open(os.path.join(d,f),os.O_RDONLY); os.fsync(fd); os.posix_fadvise(fd,0,0,os.POSIX_FADV_DONTNEED); os.close(fd)
        except OSError: pass
P
}
say() { local tag=$1; shift; local line; line=$(timeout "${LIMIT:-900}" "$bun" "$b" "$@" 2>"$work/err" | tail -1); local code=$?
  [ -z "$line" ] && line="{\"phase\":\"$1\",\"store\":\"$2\",\"failed\":$(grep -m3 -iE "error|kind" "$work/err" | cut -c1-600 | python3 -c 'import json,sys;print(json.dumps(sys.stdin.read()))')}"
  echo "{\"tag\":\"$tag\",\"load1\":$(cut -d' ' -f1 /proc/loadavg),$(echo "$line" | cut -c2-)" | tee -a "$out"; }
mkdir -p "$work"
for s in "$@"; do
  for mode in ${MODES:-plain --search}; do [ "$mode" = plain ] && mode=""
    [ "$s" = hawdb-append ] && [ -n "$mode" ] && continue
    d="$work/$s${mode#--}"; rm -rf "$d"
    LIMIT=${LOAD_LIMIT:-3600} say load load "$s" "$d" "$src" $mode
    for i in $(seq "${ROUNDS:-3}"); do
      drop "$d"; say "cold$i" open "$s" "$d" "$src"
      say "warm$i" open "$s" "$d" "$src"
      drop "$d"; say "cold$i" start "$s" "$d" "$src"
      say "warm$i" start "$s" "$d" "$src"
      say "warm$i" reads "$s" "$d" "$src" $mode
      say "warm$i" copy "$s" "$d" "$src"
    done
    # What writes: on a copy each time, so each round starts from the same store.
    for i in $(seq "${ROUNDS:-3}"); do
      for f in "" "--fsync" "--fsync --burst"; do
        rm -rf "$work/w"; cp -a "$d" "$work/w"; say "w$i" append "$s" "$work/w" "$src" $mode $f
      done
    done
    if [ -n "${STEADY:-}" ]; then for i in $(seq "$STEADY"); do rm -rf "$work/w"; cp -a "$d" "$work/w"; say "w$i" steady "$s" "$work/w" "$src" $mode; done; fi
    rm -rf "$work/w"; cp -a "$d" "$work/w"; [ -n "${FORGET:-}" ] && say f forget "$s" "$work/w" "$src" $mode
    rm -rf "$work/w" "$d"
  done
done
