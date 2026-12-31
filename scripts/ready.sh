#!/bin/sh
# `bun run ready` before a push: the checks that take seconds here and cost a whole CI round there.
# (16 of the 47 PR failures of 2026-12-10 to 12-23 were a stale web bundle or gofmt.)
cd "$(dirname "$0")/.." || exit 1
bad=0
no() { echo "not ready: $1"; bad=1; }
bun run build:web >/dev/null 2>&1 || no "the web bundle doesn't build (bun run build:web)"
git diff --quiet HEAD -- apps/web/static || no "apps/web/static is new: commit it (built with Bun $(bun --version); CI has $(sed -n 's/.*BUN_VERSION: "\(.*\)"/\1/p' .github/workflows/ci.yml))"
if command -v gofmt >/dev/null; then
  f=$(cd apps/desktop && gofmt -l .)
  [ -z "$f" ] || no "gofmt -w: $f"
fi
bun run typecheck >/dev/null 2>&1 || no "bun run typecheck"
bun scripts/check-links.ts >/dev/null 2>&1 || no "bun scripts/check-links.ts"
bun scripts/check-binaries.ts >/dev/null 2>&1 || no "bun scripts/check-binaries.ts"
p=$(bun scripts/check-patches.ts 2>&1 >/dev/null) || no "$p"
[ $bad = 0 ] && echo ready
exit $bad
