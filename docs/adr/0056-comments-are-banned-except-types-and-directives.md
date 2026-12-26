# Comments are banned except type annotations and tool directives

Status: Accepted, 2026-12-08. Supersedes the Comments rule in `CODING_STANDARDS.md` that allowed concise JSDoc on public entry points.

## Context

Most comments in the codebase were one of four things: a restatement of the code (tautology), a note that excused a workaround (excuse), a description of code that no longer exists (stale), or a decision that belonged in an ADR. Comments drift from the code and make a hacky implementation look intended. The only comments that earn their place are type annotations, which `tsc` (checkJs) reads, and directives, which tools read.

## Decision

- Comments are not allowed in source. The one exemption is a JSDoc block that holds only type tags: `@type`, `@typedef`, `@param`, `@returns`, `@template`, `@property`, `@satisfies`, `@import`, `@callback`, `@overload`, `@this`, `@enum`. A parameter name may follow its type. Any prose makes the block a comment.
- Tool directives are exempt: `prettier-ignore`, `@ts-*`, `@vitest-*`, `global`, `istanbul`, `c8`, `jsdoc`, and a shebang.
- The rule is `sky/no-comments` in `frontend/lint-rules/no-comments.mjs`, enabled for every source file. Its test is `frontend/scripts/lint-patterns.test.mjs`.
- A comment that holds a decision moves into an ADR, and the code states the rule without it. An excuse for a workaround is deleted, and the workaround gets its own issue.
- Ratchet: the rule runs through the oxlint baseline (`frontend/lint-baseline.json`). A file may keep an existing violation only as a recorded count, and a count may only fall. A new comment fails the lint.
- This change removed the comments that existed at the time. The decision records they held moved into ADRs 0042 to 0055. The excuses were filed as issues.

## Considered options

- **Keep concise JSDoc on public entry points** (the old rule). Rejected: the prose still drifts, and the exemption was the loophole that let most comments stay.
- **Ban comments with no exemption.** Rejected: `tsc` reads JSDoc types under checkJs, so deleting them would break the type baseline, and tools need their directives.

## Consequences

- A reader who needs the reason for a line finds it in an ADR, not in the source.
- Lines of code fall by the number of comment lines removed. The type annotations that remain are counted in the code.
- The `/delete-comment` skill (.claude/skills/delete-comment/SKILL.md) repeats the removal process for a file or a directory.

## Amendment 2026-12-26 (the skill is gone).

The `/delete-comment` skill named above is no longer in the repository. The lint rule and its ratchet are unchanged.
