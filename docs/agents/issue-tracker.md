# Issue tracker: GitHub

Issues and specs live as GitHub issues. Use `gh`; its `--help` covers the commands, including `--parent` for sub-issues and `--blocked-by` for native blocking links. Read an issue with `gh issue view <n> --json title,body,labels,comments`; `--comments` leaves out the body.

Triage labels use the default names: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`.

**PRs as a request surface: no.** _(`/triage` reads this flag.)_

## Closing a ticket

A ticket that needs a code change closes only when its PR merges into `main`. Put `Closes #<n>` in the PR body; never close it by hand before then. Close `wontfix` tickets by hand, with the reason. After the merge, run `scripts/worktree.sh --done <name>` before starting the next ticket.

## Wayfinding operations

Used by `/wayfinder`.

- **Map**: one issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body.
- **Child ticket**: a sub-issue of the map, labelled `wayfinder:<type>` (`research`, `prototype`, `grilling` or `task`).
- **Frontier**: the map's open children with no assignee and no open blocker, in map order. `gh issue view <n> --json blockedBy` also lists closed blockers, so count only the open ones.
- **Claim**: `gh issue edit <n> --add-assignee @me`, the session's first write.
- **Resolve**: comment the answer, close the ticket by hand (it has no PR), then add its gist and link to the map's Decisions-so-far.
