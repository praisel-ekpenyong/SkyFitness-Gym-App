# DESIGN.md: Sky

Sky's mark is a loaded bar, and every set draws your own. It is read at arm's length between sets by someone out of breath, so on a screen used at the bench the number is the largest thing.

The look is black, one neon yellow, very wide heavy lettering and dark gym photographs. It is loud in a few places and quiet everywhere else.

`npm test` holds contrast, the type scale, weights, flat surfaces and what each colour may mark, and its allowlists say why. `npm run review:audit` measures overflow, 44px targets and 11px type down to 360px wide. What they cannot judge:

- **Few and large.** A screen has one large thing. Give it room before adding a second. Rows sit on hairlines, not in boxes.
- **Photos carry the exercise or the day.** They appear behind a name on Home, Plan and the workout, always dark enough to read over, in both themes. Never behind a control you type into.
- **Two typefaces.** Special Gothic Expanded One is for names and numbers. Special Gothic is for everything else. A long name steps down in size before it wraps badly or is cut.
- **Colour is work.** The accent marks work done or the one `.go` key on a screen. Yellow is a Record, orange a running workout, red destructive or fatigued. Everything else is ink. Colour says good or bad, never up or down.
- **The drawing tells the truth.** Plates are grey, sized by weight, and appear only as plates. A load no plates can make is reported, not rounded. Missing is a dash; zero is a zero.
- **Motion acknowledges.** Presses, sheets and the rest dock answer in 120 to 260ms on one ease-out curve. Nothing makes an entrance, bounces or runs on its own except the "in progress" dot.
- **Shapes are machined.** UI shapes are never round; only chart points and drawings inside icons are.
- **Icons** come from Tabler first, Lucide second, credited in `NOTICE.md`. Sky draws none of its own.
- **Copy** is plain and never nags: no guilt, no flames, no invented numbers. Actions start with a verb, in sentence case, and drop the noun on the thing's own screen ("Delete", not "Delete routine"). "Delete" destroys something saved; "Remove" takes a set or exercise off.
