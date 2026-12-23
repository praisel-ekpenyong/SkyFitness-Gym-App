# update copies only what changed

Status: Accepted, 2026-11-18. Implemented 2026-11-18 (`.scratch/architecture-review-2026-11/issues/04`).

## Context

`update(mut)` in `store/useStore.ts` deep-copies the whole Profile before every change, and `save()` writes all of
it to localStorage. The Training log reads (`best`, `records`, `e1rmSeries`) cache in WeakMaps keyed by the
`workouts` array, so every change, even ticking one Set, gives them a new array and throws the caches away. Measured
on desktop Node on 2026-11-18 with synthetic history (6 exercises × 4 sets per Workout): 400 Workouts are 700 KB and
cost about 25 ms per tap in copy, serialise and cache rebuild; 1,000 Workouts are 1.8 MB and about 68 ms. A phone is
several times slower.

## Decision

1. `update(mut)` runs the mutator through immer's `produce`. Mutators keep their current form: they change the draft
   in place. Branches the mutator does not touch keep their identity, so a Set tap leaves `S.workouts` as the same
   array.
2. The `_ts` stamp is set inside `produce`. `save()` reads its argument and never writes to it.
3. immer's auto-freeze is on in tests and off in production, so code that changes state outside `update` fails the
   suite rather than corrupting a frozen object in a user's browser.

## Consequences

- Identity-keyed caches survive edits that do not touch their input.
- One runtime dependency (immer).
- Every write to the Profile must go through `update` or `act`. That was already the rule; the freeze in tests now
  enforces it.
- `save()` still serialises the whole Profile. Splitting storage by key is a separate decision, not taken here.

2026-11 amendment: when a set tap's save passes 30 ms on the owner's phone, `workouts` moves under its own storage key, so a tap serialises one key instead of the whole Profile.

## Amendment 2026-12-23 (writes go through commands).

`update(mut)` is no longer on the store's interface. Every write to the Profile goes through `act`, `actRoutine` or `actProfile`, each inside `produce`, so the copy-only-what-changed rule and the test-time freeze above apply to commands. See [ADR 0057](./0057-screens-change-the-profile-through-commands.md).

## Amendment 2026-12-23 (a tap no longer re-reads the finished log).

A Set tap still read and wrote every finished Workout. With 1,500 Workouts and a 4× CPU slowdown, a tap took about 530 ms: about 350 ms to convert and serialise the log, and about 195 ms to read it again for each exercise on screen. This replaces the 2026-11 plan to move `workouts` to its own storage key, so the stored format does not change.

- `lib/profile/text.ts` writes the same text as `JSON.stringify`, and keeps the text of each finished Workout and Weigh-in, keyed by the object. `lib/profile/keys.ts` keeps their stored form the same way. Only what changed is converted and serialised again.
- `lib/progression-stream.ts` keeps the streams it has read, keyed by the `workouts` array and the Catalogue. `logWith(log, added)` builds a log with one more Workout that reads only the added one.
- These caches trust identity, so a finished Workout or the `workouts` array must never be edited in place. The lint rule and the test-time freeze already enforce that, and tests now grow a log the way the app does.
- What is left of a tap is mostly the localStorage write itself, which grows with the size of the text.
