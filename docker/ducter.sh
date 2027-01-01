#!/bin/sh
# `ducter` in the container image: the real one, run as whoever owns /data.
#
# It is how the container starts and what `docker compose exec ducter ducter …` runs, so neither
# leaves root's files in the person's folder. An empty folder of root's (one Docker just made) goes
# to user 1000. With `user:` set it is already someone else, and changes nothing.
#
# It begins as root, and a task can write anything into that folder. So nothing of the folder is run, read or
# followed before the drop: programs come from the system's own places alone, and which Ducter runs (the image's, or
# a newer one in the folder) is chosen after it, by keep.py.
set -eu
path=$PATH
PATH=/usr/sbin:/usr/bin:/sbin:/bin
data=/data
ducter=/usr/local/lib/ducter/ducter
keep=/usr/local/lib/ducter/keep.py

say() { # <en> <zh>
  case "${DUCTER_LOCALE:-}" in zh*) printf '%s\n' "$2" ;; *) printf '%s\n' "$1" ;; esac >&2
}

# The container's own start (ENTRYPOINT), not a line somebody runs in it.
main=
if [ "${1:-}" = --container ]; then
  shift
  case "${1:-}" in up | worker) main=1 ;; esac
fi

# Held up by keep.py because Ducter keeps dying: nothing is under way, and only a newer version helps. Ducter
# itself can't be asked then, so the answer is here. keep.py itself, by whose child it is (the container's first
# process, or this image's tini under one of Docker's): whatever else takes its name has another parent.
held() {
  cat /proc/[0-9]*/status 2>/dev/null | awk '
    /^Name:/ { n = $2 } /^Pid:/ { p = $2; name[p] = n } /^PPid:/ { up[p] = $2 }
    END { for (p in name) if (name[p] == "ducter-held") { u = up[p]; if (u == 1 || (name[u] == "tini" && up[u] == 1)) ok = 1 }; exit !ok }'
}
if [ "${1:-}" = updater ] && held; then
  echo "Ducter keeps stopping, so nothing is under way"
  exit 0
fi

uid=$(id -u) gid=$(id -g)
[ -n "$main" ] || keep="$keep --once"
# The person's own programs come first for Ducter itself, as in any home.
# shellcheck disable=SC2086 # $keep is words
set -- env "PATH=$data/.local/bin:$path" $keep "$ducter" "$@"
if [ "$uid" = 0 ]; then
  uid=$(stat -c %u "$data") gid=$(stat -c %g "$data")
  if [ "$uid" = 0 ]; then
    uid=1000 gid=1000
    [ -n "$(ls -A "$data")" ] || chown "$uid:$gid" "$data" 2>/dev/null || true
  fi
  # Ids past the ones /etc/passwd has (a company's directory); a read-only system goes without.
  getent passwd "$uid" >/dev/null ||
    { echo "ducter:x:$uid:$gid:Ducter:$data:/bin/bash" >>/etc/passwd; } 2>/dev/null || true
  set -- setpriv --reuid "$uid" --regid "$gid" --clear-groups "$@"
  as="setpriv --reuid $uid --regid $gid --clear-groups"
else
  as=
fi

for d in "$data" "$data/.ducter"; do
  # shellcheck disable=SC2086 # $as is words, or nothing
  if [ -e "$d" ] && ! $as test -w "$d"; then
    fix="docker compose run --rm --user 0 --entrypoint chown ducter -R $uid:$gid $data"
    say "Ducter can't write to its folder ($d) as user $uid. Run this once, then start it again: $fix" \
      "Ducter 写不了它的文件夹（$d，用户 $uid）。运行一次下面这行，再启动：$fix"
    exit 1
  fi
done

case " $* " in *" up "*)
  mountpoint -q "$data" || say "Nothing is mounted at $data: everything here goes away with this container. Add  volumes: [\"./ducter:$data\"]" \
    "$data 没有挂载文件夹：换掉这个容器，里面的一切就没了。加上  volumes: [\"./ducter:$data\"]" ;;
esac

exec "$@"
