#!/usr/bin/env bash
# Which CI jobs a PR needs (ci.yml, "what changed"; D1102). Its changed files come on stdin, one a line.
# A job is left out only when this can tell it isn't needed: no files, or a grep that fails, runs it.
here=$(cd "$(dirname "$0")" && pwd)
files=$(cat)

# matches <pattern>: 0 some file does, 1 none does, 2 can't tell.
matches() { grep -qE "$1" <<<"$files"; }

desktop=true
if [ -n "$files" ]; then
  unread=$(grep -v '^!' "$here/desktop-unread.txt" | paste -sd '|' -)
  read=$(sed -n 's/^!//p' "$here/desktop-unread.txt" | paste -sd '|' -)
  if [ -n "$unread" ] && [ -n "$read" ]; then
    grep -qvE "$unread" <<<"$files"
    other=$?
    matches "$read"
    back=$?
    if [ "$other" = 1 ] && [ "$back" = 1 ]; then desktop=false; fi
  fi
fi
echo "desktop=$desktop"

job() { # <name> <pattern>
  matches "$2"
  local got=$?
  if [ -n "$files" ] && [ "$got" = 1 ]; then echo "$1=false"; else echo "$1=true"; fi
}
job android '^apps/android/|^\.github/workflows/ci\.yml$'
job link '^packages/cli/(package\.json|src/(worker|hold|(move|backup)[^/]*)\.ts|test/(link-faults|move-switch|backup-switch))|^packages/(core/(src/(workers|log|mcp|move-|backup-)|test/backup-life)|runner/src/(runner|remote|session-|tools-door|worker-host|holder|home-sessions)|protocol/src/(link-store|internal))'
job browser '^packages/cli/package\.json$|^packages/core/(src/(browser|saved)/|test/browser-frames-chrome)|^\.github/workflows/ci\.yml$'
job image '^docker/|^packages/core/src/browser/(chrome|run)\.ts$|^scripts/(install\.sh|ci/image(-check|-update-check)?\.sh)$|^packages/cli/(package\.json|build\.sh|src/(main|doctor|image-log)\.ts)$|^packages/protocol/src/image\.ts$|^packages/core/src/(box-program|update|updates|update-all|updater)\.ts$|^packages/cli/src/update\.ts$|^\.github/workflows/(ci|release)\.yml$'
