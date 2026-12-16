#!/bin/sh
set -eu
name=${1:-}
case "$name" in
  ''|*[!a-z0-9-]*) echo "usage: scripts/worktree.sh <name>   makes .worktrees/<name> on ticket/<name> from origin/main, with linked dependencies" >&2; exit 2 ;;
esac
main=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")
modules=$main/frontend/node_modules
if [ -L "$modules" ] || [ ! -d "$modules" ]; then
  echo "worktree: $modules must be a real folder; run npm install in $main/frontend" >&2
  exit 1
fi
git -C "$main" fetch --quiet origin main
git -C "$main" worktree add "$main/.worktrees/$name" -b "ticket/$name" origin/main
ln -s "$modules" "$main/.worktrees/$name/frontend/node_modules"
echo "$main/.worktrees/$name"
