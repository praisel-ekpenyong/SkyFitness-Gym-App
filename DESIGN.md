# DESIGN.md: Sky

Sky looks like a serious gym: real photos of training, big wide lettering, black, and one yellow. It is read at arm's length between sets by someone out of breath, so each screen says one thing.

`npm test` holds contrast, the type scale, weights, flat surfaces and what yellow may mark, and its allowlists say why. `npm run review:audit` measures overflow, 44px targets and 11px type down to 360px wide. What they cannot judge:

- **One photo, one huge heading, one yellow key.** Then a few roomy rows. When a screen feels tight, take something off it or move it one tap away; never shrink the gaps.
- **Yellow is work.** It marks the one thing to press next, what is done, and what got better. Red removes something or says a number got worse. Everything else is white or grey.
- **The set in front of you.** The logging page shows one set. Its weight and reps are the largest things on it, and the main key stays in the same place.
- **The drawing tells the truth.** Plates appear only as plates. A load no plates can make is reported, not rounded. Missing is a dash; zero is a zero.
- **Photos** are dark, real and free to use, credited in `NOTICE.md`, and shaded only where words sit on them. No drawings or renders stand in for them. The muscle chart and the exercise animations stay.
- **Motion acknowledges.** Presses and sheets answer in 120 to 260ms on one ease-out curve, and a closed sheet leaves the way it came. A full screen changes at once. Nothing makes an entrance, bounces or runs on its own.
- **Icons** come from Tabler first, Lucide second, credited in `NOTICE.md`.
- **Copy** is plain and never nags: no guilt, no flames, no invented numbers. Actions start with a verb, in sentence case. "Delete" destroys something saved; "Remove" takes a set or exercise off.
