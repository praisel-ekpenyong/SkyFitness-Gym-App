# Test oracles, shared mocks and literal keys

Status: Accepted, 2026-12-08.

## Context

A test that derives its expectation from the same module it checks passes by construction. A saved key that is computed rather than written as a literal can be renamed and strand a lifter's data. Shared boundary mocks can silently hide new exports.

## Decision

- **Literal oracles**: where a test checks a label, a muscle, a key or a catalogue list the lifter sees, the expectation is a literal, not read from the taxonomy module. A taxonomy mistake must not move the component and its expectation together. This covers the filter chip order (`lats-remaining.test.jsx`, `test/catalogue-queries.js`), the muscle fixture (`stats-selectors.test.js`), the unit factor (`units.test.js`) and the Library filter (`views/Library.test.jsx`).
- **Persisted keys** are literals. Renaming one would strand every lifter's saved log. `test/fake-storage.js` and `platform/storage.test.js` both hold the literal.
- **Shared boundary mocks** (`src/test/platform-mocks.js`) each start from the real module. A new export is mocked, or kept, without editing every test, and a test cannot see a module with a missing export.
- **Calendar fixtures** use local noon, so day keys derived from the test clock do not shift with the runner's timezone.
- **Prospective Prescription** tests check concrete next targets independent of the reading, so a wrong summary cannot pass them.
- **Restore keys**: see [ADR 0046](./0046-profile-admission-restore-and-normalisation.md).

## Consequences

- A test failure after a taxonomy or key change is a real finding about the lifter, not a self-consistent refactor.
