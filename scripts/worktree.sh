#!/bin/sh
set -eu
usage() {
  echo "usage: scripts/worktree.sh <name>          makes .worktrees/<name> on ticket/<name> from origin/main, with its own copy of the dependencies" >&2
  echo "       scripts/worktree.sh --done <name>   after its PR merges: updates main, removes .worktrees/<name> and ticket/<name>; stops if a program is still in the folder" >&2
  exit 2
}
programs_in() {
  for link in /proc/[0-9]*/cwd; do
    dir=$(readlink "$link" 2>/dev/null) || continue
    case "$dir" in "$1"|"$1"/*) ;; *) continue ;; esac
    proc=${link%/cwd}
    echo "  ${proc#/proc/} $(tr '\0' ' ' 2>/dev/null <"$proc/cmdline" | cut -c1-120)"
  done
}
finish=
if [ "${1:-}" = --done ]; then finish=1; shift; fi
name=${1:-}
case "$name" in ''|*[!a-z0-9-]*) usage ;; esac
main=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")
if [ -n "$finish" ]; then
  git -C "$main" fetch --quiet --prune origin
  if ! git -C "$main" merge-base --is-ancestor "refs/heads/ticket/$name" origin/main; then
    echo "worktree: ticket/$name is not merged into origin/main; nothing was removed" >&2
    exit 1
  fi
  cd "$main"
  tree=$(cd ".worktrees/$name" 2>/dev/null && pwd -P) || tree=
  inside=
  [ -z "$tree" ] || inside=$(programs_in "$tree")
  if [ -n "$inside" ]; then
    echo "worktree: a program is still in $tree; nothing was removed. Close it and run this again:" >&2
    echo "$inside" >&2
    exit 1
  fi
  git -C "$main" checkout --quiet main
  git -C "$main" merge --quiet --ff-only origin/main
  git -C "$main" worktree remove "$main/.worktrees/$name"
  git -C "$main" branch --quiet -D "ticket/$name"
  echo "removed .worktrees/$name and ticket/$name; main is at $(git -C "$main" rev-parse --short HEAD)"
  exit 0
fi
modules=$main/frontend/node_modules
if [ -L "$modules" ] || [ ! -d "$modules" ]; then
  echo "worktree: $modules must be a real folder; run npm install in $main/frontend" >&2
  exit 1
fi
git -C "$main" config core.hooksPath .githooks
git -C "$main" fetch --quiet origin main
git -C "$main" worktree add "$main/.worktrees/$name" -b "ticket/$name" origin/main
copy=$main/.worktrees/$name/frontend/node_modules
mkdir "$copy"
find "$modules" -mindepth 1 -maxdepth 1 ! -name '.vite*' -exec cp -a --reflink=auto -t "$copy" {} +
echo "$main/.worktrees/$name"
