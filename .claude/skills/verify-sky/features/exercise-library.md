# Exercise library

A lifter browses about 1,300 exercises with animations. They search by name, filter by muscle or equipment, star favourites, open an exercise's details, add it to a routine, and create their own exercises.

## Sub-features

- `lib-search` searches by name (tokenised and ranked), with "Clear".
- `lib-filter` filters by muscle chip ("Chest", "Quads"…), by equipment, and by "Favorites (N)".
- `lib-favourite` uses "Add to favorites" / "Remove from favorites" on each row.
- `lib-details` opens a row's details: animation, muscles, steps, best, 1RM calculator.
- `lib-custom` uses "Create your own exercise" (name, primary muscle, optional secondary muscles and description), plus edit and delete.
- `lib-add-to-routine` uses "Add to a routine" from a row or from the details.

## How to get to it (user POV)

- Nav "Exercises" (`#/library`).
- The "Add exercise" picker in a routine or a workout has the same search, filters and "Create your own exercise".

## Driving it with drive.mjs

Preconditions:

- Seed `demo`, with 2 favourites and no custom exercises.

- **Search.** Fill textbox "Search exercises" with `close-grip bench`. The button "barbell close-grip bench press" is listed.
- **Favourite.** In that row choose "Add to favorites". It becomes "Remove from favorites", and the filter reads "Favorites (3)".
- **Create.** Clear the search and choose the button whose name starts with "Create your own exercise". In the dialog, fill "Exercise name" with `Verify Sled Push`, choose the muscle "Quads", and choose "Create exercise". The dialog closes and the toast reads `"Verify Sled Push" created`.
- **State.** `state()` shows `favorites` grew by one, and `customEx` is `[{n: 'Verify Sled Push', tg: 'quadriceps', custom: true}]`.
- **Proof.** Reload `#/library` and search `verify sled`. The row "Verify Sled Push" reads "Quads · Custom".

Run: `node .claude/skills/verify-sky/scripts/drive.mjs .claude/skills/verify-sky/journeys/exercise-library.mjs`. Not covered yet: muscle and equipment filters, details and the 1RM calculator, editing or deleting a custom exercise, and "Add to a routine".

## Gotchas

- The library and the picker list both have a textbox "Search exercises". Scope it to the dialog when the picker is open.
- Each row is a button that contains its own favourite and "Add to a routine" buttons. Scope those to the row.
- Custom exercises are stored with short keys (`n`, `tg`), not `name`.
- Exercise images load from a CDN, and offline runs log 404s for them. Ignore those.
