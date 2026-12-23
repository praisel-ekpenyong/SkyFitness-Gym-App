# Sky

A single-user, no-login, backend-free gym and body-weight tracker: a static React 19 + Vite PWA in `frontend/`. Everything a lifter logs lives only on their device, so losing or rewriting it is the worst bug there is.

- `npm run check` in `frontend/` runs what CI runs. A failure message states the rule it enforces. Fix the code; baselines only shrink.
- Work in a worktree: `scripts/worktree.sh <name>`. The root checkout refuses commits.
- Issues live in GitHub Issues; `docs/agents/issue-tracker.md` has the `gh` workflow.
- The repository and its issues are public. Keep personal remarks out of commits, issues and PRs.

| Rule | Enforced by |
| --- | --- |
| New set, Target, Routine or custom exercise fields need a load rule | `tsc`: `lib/profile/repair.ts`, `normalize.ts` |
| Read number text whole, not by its start | ESLint |
| Tell the lifter a command was refused | ESLint |
| Docs name files that exist | `check-doc-paths.mjs` |
