# Sky

A single-user, no-login, backend-free gym and body-weight tracker: a static React 19 + Vite PWA in `frontend/`. Everything a lifter logs lives only on their device, so losing or rewriting it is the worst bug there is.

- In `frontend/`, `npm run check` and `npm run verify -- all` are the two CI jobs. A failure message states the rule it enforces. Fix the code; baselines only shrink.
- Work in a worktree: `scripts/worktree.sh <name>`.
- Issues live in GitHub Issues; `docs/agents/issue-tracker.md` says how they close and how `/wayfinder` uses them.
- The repository and its issues are public. Keep personal remarks out of commits, issues and PRs.
