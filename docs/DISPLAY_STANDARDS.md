# Display formatting standards

Part of the coding standards: the opening of [`CODING_STANDARDS.md`](../CODING_STANDARDS.md) says how to read a rule (**Runs**, **To add**, **Judgement call, no tooth**) and lists the tools.


### One owner per derived value

Each derived value is read from the function that owns it and never recomputed
inline. A second copy drifts. Exception: none; a copy is deleted, not allowlisted.

| Value | Owner |
|---|---|
| Day key, month key, today, Monday-first week, the length of a day | `lib/dates.ts` (`todayISO`, `isoOf`, `monthKey`, `mondayOf`, `DAY_MS`) |
| kg and lb conversion, one-decimal rounding, the unit cascade, the Profile unit | `lib/units.ts` (`normalizeWeight`, `round1`, `resolveSetWeight`, `profileUnit`) |
| Best, Records, Tonnage, last session, Estimated 1RM series | `lib/training-log.js` |
| Estimated 1RM formula and `REP_CAP` | `lib/onerm.ts` |
| A Workout's timestamp | `workoutTimestamp` in `lib/dates.ts` |
| Durations and clock text | `lib/format.js` |

**Why:** the strongest bug class in the history: `fbff6fd` (Step done),
`b85ff0a` (set counts), `a1703bd` (body weight), `6cd4bf9` (raw catalogue),
`24f1969` and `c4e36a8` (kind to icon), `2ce7f79` (unit), `9c89dd8` (streak). The
review on 2026-11-25 found `latestWorkSetAt` re-implementing `workoutTimestamp`,
four copies of `round1` and the length of a day spelled seven ways; all three
now import the owner.
**Runs:** ESLint `no-restricted-syntax` selectors in `frontend/eslint.config.js`,
each failing outside its owner with a message naming the owner:
`Identifier[name='LB_TO_KG']` and the literals `2.2046` and `0.4535` (0 hits; the
copies in `lib/import-csv.js` and `lib/bodyweight.ts` are fixed);
`LogicalExpression[right.value='kg']` (0 hits; the `lib/` copies now call `profileUnit`, exempt in `lib/units.ts`); the inline
`Math.round(x * 10) / 10`, selector
`BinaryExpression[operator='/'][right.value=10][left.callee.object.name='Math'][left.callee.property.name='round'][left.arguments.0.operator='*'][left.arguments.0.right.value=10]`
(<!-- ratchet: eslint-selector-suppressions.json#Round to one decimal with round1 from lib/units.ts, not Math.round(x * 10) / 10. -->10 hits in 8 files<!-- /ratchet --> outside `lib/units.ts`);
`(getDay() + 6) % 7`, selector
`BinaryExpression[operator='%'][right.value=7][left.type='BinaryExpression'][left.operator='+'][left.right.value=6][left.left.callee.property.name='getDay']`
(no hits outside `lib/dates.ts`). The `% 7` selector does not hit `padded.length % 7`
(`sheets/history.jsx`). Every hit is baselined in
`frontend/eslint-suppressions.json`; `frontend/scripts/owner-selectors.test.mjs`
pins each selector and its owner. A division by 30 outside `lib/onerm.ts` fails as an
Epley copy (`EPLEY_SYNTAX`, pinned in `frontend/scripts/prose-rules-lint.test.mjs`).
Timestamp copies are a judgement call, no tooth; a duplicate-code tool would be noise.

### Local dates, never UTC

Build a day key with `todayISO()` or `isoOf()`, and parse a day-only string with
one helper in `lib/dates.ts`. Never write `toISOString().slice(0, 10)` and never
`new Date('YYYY-MM-DD')`. Exception: `lib/plans/scenarios.test.js`, the dev scenario
generator, which is UTC end to end on purpose.

**Why:** `toISOString()` is UTC, so a lifter west of Greenwich logging in the
evening gets tomorrow's key. `lib/progression.js` (line 762) does exactly that.
A day-only string parses as UTC midnight, so an unstamped Workout sorts hours
off a stamped one: `lib/dates.ts` (line 89), `lib/training-log.js` (line 182),
`lib/import-csv.js` (lines 400 and 412).
**Runs:** ESLint `no-restricted-syntax` in `frontend/eslint.config.js` on
`CallExpression[callee.property.name='slice'][callee.object.callee.property.name='toISOString']`
and on
`NewExpression[callee.name='Date'][arguments.length=1] > :matches(MemberExpression[property.name='d'], Identifier[name='d'])`.
Both messages name `todayISO`, `isoOf` and `parseDay`. `lib/plans/scenarios.test.js`
formats UTC dates directly without `toISOString()`. A hand-padded day or month key fails too:
`CallExpression[callee.property.name='padStart'][arguments.0.value=2][arguments.1.value='0']`
in `src/`, exempt in `lib/dates.ts`, `lib/format.js` (clock text) and tests, 0
suppressions. `frontend/scripts/local-dates-lint.test.mjs` pins the selectors and
the exemptions.

### The clock is an argument in `lib/`

`lib/` takes `now` as an argument and never reads the clock. No `Date.now()`,
no `new Date()`, and no `now = Date.now()` default. Outside `lib/` the clock is
read at the edge: `store/`, `platform/` and event handlers. Exception: `uid()`
in `lib/format.js` and `todayISO()` in `lib/dates.ts`. This is the only place
the rule is stated; the other sections point here.

**Why:** a default hides the clock from every caller that omits it, and tests run
on wall time without saying so. `streakOf(S, today = Date.now())` even names a
millisecond value `today`. Seven reads sat outside the two owners: four were
defaults (in `lib/active-finish.js`, `lib/profile/normalize.js`, and the
then-separate streak and history modules), one a bare `Date.now()` inside a
filter (`lib/effort.js`). Those five are fixed: the caller passes `now`. Two
remain in `lib/active-finish.js` and `lib/active-session.js`, baselined.
**Runs:** oxlint `eslint/no-restricted-properties` (`Date.now`), in an
`overrides` block for `src/lib/**` with the two owner files and tests excluded,
and ESLint `no-restricted-syntax`
(`NewExpression[callee.name='Date'][arguments.length=0]`) scoped the same way.
The two remaining `Date.now()` reads are in `frontend/lint-baseline.json`
(oxlint, one each); `frontend/eslint-suppressions.json` holds none, because no
`new Date()` read sits outside the owners.

### Single-owner formatting

Formatting logic must never be duplicated across components:
- **Durations, timestamps, and numbers**: the owner table above names the owners
  (`lib/format.js`, `lib/dates.ts`). Hand-rolled division (`seconds % 60`) or
  `padStart(2)` formatting is prohibited.
- **Set badges**: Format via `frontend/src/lib/set-label.js`.
- **Units and plate grids**: Format via `frontend/src/lib/units.ts` and
  `frontend/src/lib/plates.ts`.
- **Toasts**: Dispatched exclusively through `useUI().toast()` and rendered by
  `components/Toast.jsx`.

Exception: the owner files themselves.
**Runs:** ESLint `no-restricted-syntax` on `BinaryExpression[operator='%'][right.value=60]`,
failing outside `lib/format.js` and `lib/dates.ts`, 0 suppressions. The rest is a
judgement call, no tooth.

### Localization readiness

All user-facing strings must be wrapped in `t('literal')` from
`frontend/src/lib/i18n.ts` ([ADR 0003](./adr/0003-english-only.md)).
Although Sky currently ships in English only, `t()` enables parameter
interpolation (`{0}`) and keeps the application translation-ready without
re-architecting string calls. Exception: a dev-only error message that no
lifter sees.

**Runs:** `frontend/src/i18n-lint.test.js` walks the JSX strings of views,
sheets and components, and their attribute text (`aria-label`, `title`,
`placeholder`, `alt`): a literal word there fails.
