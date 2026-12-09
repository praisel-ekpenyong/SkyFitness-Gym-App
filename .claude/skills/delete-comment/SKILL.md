---
name: delete-comment
description: Remove code comments from a file or folder in the Sky repo, the way ADR 0056 requires. Sorts each comment as Tautology, Excuse, Stale or Decision Record, deletes it, files a GitHub issue for an Excuse, or moves a Decision Record into an ADR, then checks that the ESLint comment ban, the type baseline and the tests still pass. Use when asked to delete, purge or clean up comments, to bring a file in line with the no-comments rule, or to repeat the comment purge on another folder.
---

# Delete comments

The rule is `sky/no-comments` (`frontend/eslint-rules/no-comments.mjs`, [ADR 0056](../../../docs/adr/0056-comments-are-banned-except-types-and-directives.md)). It bans every comment except:

- a JSDoc block that holds only type tags (`@type`, `@typedef`, `@param {T} name`, `@returns {T}`, `@template`, `@property`, `@satisfies`, `@import`, `@callback`, `@overload`, `@this`, `@enum`);
- a tool directive (`eslint…`, `prettier-ignore`, `@ts-…`, `@vitest-…`, `global`, `istanbul`, `c8`, `jsdoc`, a shebang).

Type tags stay because `tsc` reads them under checkJs. Directives stay because tools read them. Everything else goes.

Work only in a `.worktrees/<name>` worktree on a `ticket/<name>` branch, as AGENTS.md requires. Run from the worktree root, and check `git rev-parse --show-toplevel` first.

## 1. List the hits

From `frontend/`, with `<path>` relative to `frontend/`:

```bash
npx eslint <path> -f json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{for(const f of JSON.parse(s))for(const m of f.messages)if(m.ruleId==='sky/no-comments')console.log(f.filePath+':'+m.line)})"
```

The rule reports each banned comment's start line. Read the comment text at that line, and the lines below it when it is a block.

Comments outside ESLint's reach (`.css`, `.json`, `.yml`, `.sh`, the `.githooks` hook, `.claude/**`) are not reported. Find them by reading the file.

## 2. Sort each comment

| Kind | What it says | Action |
|---|---|---|
| Tautology | Repeats what the code already shows | Delete it. |
| Stale | Describes code, a ticket or a sequence that no longer exists | Delete it. |
| Excuse | Excuses a workaround that a reader would otherwise question | Delete it, and file an issue for the workaround (step 3). |
| Decision Record | Records a non-obvious decision about the code, with its reason | Move it into an ADR (step 4), then delete it. |

A JSDoc block mixes a type with prose: keep the type tags, delete the prose. `@param {T} name - description` becomes `@param {T} name`.

When unsure, prefer Decision Record: the reason is kept, and the source stops carrying it.

## 3. File an issue for an Excuse

The Excuse names a workaround. Open an issue that says what to fix, where the workaround lives, and what a fix would remove. Keep it technical, and leave out personal remarks, since the repository is public.

```bash
gh issue create -R praisel-ekpenyong/SkyFitness-Gym-App --label needs-triage --title "<what the workaround hides>" --body "$(cat <<'EOF'
<file and line, what the workaround does, and the fix that would remove it>
EOF
)"
```

Do not leave the workaround comment in place to point at the issue. Delete the comment.

## 4. Move a Decision Record into an ADR

Add the reason to an existing ADR as a dated amendment, when it extends one. Otherwise write a new ADR:

1. Take the next free number in `docs/adr/`. `frontend/src/docs.test.js` fails on a duplicate.
2. Start with `# <Decision as a sentence>` and a `Status: Accepted, <today>.` line, then `## Context`, `## Decision`, `## Considered options` if any were weighed, and `## Consequences`.
3. Name only paths that exist. `docs.test.js` checks links to tracked files, so `git add` the new file before running it.
4. Add a row to the table in `docs/adr/README.md`.
5. Amend an existing ADR with `## Amendment <date> (<topic>)` at the file's end, not in its body.

Group related Decision Records into one ADR rather than writing one per comment.

## 5. Check

Run each of these from `frontend/`. Stop on the first failure and fix it before going on.

```bash
npm run typecheck
npx eslint <path> --max-warnings 0
npx vitest run src/docs.test.js src/eslint-no-comments.test.js
```

Then run the tests for the files you changed. Use `npm test` for the whole suite.

A test that reads source text (for example a scanner test) may depend on a deleted comment. Fix the test, not the comment.

## 6. Ratchet

ESLint keeps its suppressions in `frontend/eslint-suppressions.json`. Remove an entry once its violations are gone, so the count can only fall:

```bash
npx eslint . --prune-suppressions
```

Never add an entry by hand, and never add a `sky/no-comments` disable comment: `noInlineConfig` ignores it, and the lint baseline script rejects it.

## 7. Report

Report the counts per kind (Tautology, Stale, Excuse, Decision Record), the issues filed (with links), the ADRs written or amended, and the check results. Say what was not checked.
