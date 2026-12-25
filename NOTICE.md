# Third-party notices

Sky's own source code is licensed under the **MIT License** (see [LICENSE](LICENSE)).

## Body diagram geometry

The muscle outlines the body maps are drawn from (`frontend/src/lib/body-paths.js`) are derived
from [**MuscleMap**](https://github.com/melihcolpan/MuscleMap) by Melih Colpan, used under the
**MIT License** and reproduced below. MuscleMap ships its path data as Swift source rather than
`.svg` files; the paths were converted to a JSON module, its sub-group shapes were dropped, and
nothing else about the artwork was changed.

```
MIT License

Copyright (c) 2026 Melih Colpan

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Icons

The interface icons (`frontend/src/components/Icon.tsx`) are the outline glyphs of
[**Tabler Icons**](https://github.com/tabler/tabler-icons) by Paweł Kuna, v3.52.0, used under the
**MIT License**. Three glyphs Tabler does not draw (`dumbbell`, `biceps-flexed` and `hand-fist`)
are from [**Lucide**](https://github.com/lucide-icons/lucide), v1.73.0, used under the
**ISC License**. None of the three is one of Lucide's Feather-derived icons. Both licences are
reproduced below. The path data was copied in unchanged; Sky gives the glyphs its own names and
sets the stroke width.

```
MIT License

Copyright (c) 2020-2026 Paweł Kuna

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

```
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```

## Landing page photography

The landing page (`landing/index.html`) uses four photographs from Wikimedia Commons.
They are not covered by Sky's MIT license. Each is credited in the page footer and in
[`assets/credits.json`](assets/credits.json).

- **"Close-up Hand holding dumbbell in gym"** by Nenad Stojkovic,
  [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/), via
  [Wikimedia Commons](https://commons.wikimedia.org/w/index.php?curid=116285193).
- **"Young man lifting dumbbell weight for exercise in fitness gym"** by Nenad Stojkovic,
  [CC BY 2.0](https://creativecommons.org/licenses/by/2.0), via
  [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Young_man_lifting_dumbbell_weight_for_exercise_in_fitness_gym.jpg).
- **"Aluminium Dumbbell"** by Designproduct,
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0), via
  [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Aluminium_Dumbbell.jpg).
  Altered versions must be shared under the same license.
- **"Colorful dumbbells of various sizes"** by Ser Amantio di Nicolao,
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0), via
  [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Colorful_dumbbells_of_various_sizes.jpg).
  Altered versions must be shared under the same license.

## Typefaces

Sky's interface is set in [**Special Gothic**](https://fonts.google.com/specimen/Special+Gothic) and
[**Special Gothic Expanded One**](https://fonts.google.com/specimen/Special+Gothic+Expanded+One),
bundled in `frontend/src/assets/fonts/` and used under the
[**SIL Open Font License 1.1**](https://openfontlicense.org/).

## Photographs

The photographs in `frontend/src/assets/photos/` are cropped and darkened, and are not covered by Sky's
MIT license.

Twelve come from [Unsplash](https://unsplash.com) and are used under the
[Unsplash License](https://unsplash.com/license). They are by Samuel Girven (push, proud, back, curl),
Shoham Avisrur (bench), Tyler Raye (barbell), Paweł Bulwan (dumbbell), Edgar Chaparro (pullup),
Anastase Maragos (plank), Mike Cox (treadmill), Brett Jordan (rack) and Farkas Mario (pulldown).

Eight come from [Pexels](https://www.pexels.com) and are used under the
[Pexels License](https://www.pexels.com/license/). They are by Leon Mart
([squat](https://www.pexels.com/photo/1552106/)), Jean-Daniel Francoeur
([legs](https://www.pexels.com/photo/19254709/)), Ben Pasquel
([deadlift](https://www.pexels.com/photo/12652601/)), Amar Preciado
([calves](https://www.pexels.com/photo/13965339/)), Ivan S
([pushup](https://www.pexels.com/photo/4162495/)), foad shariyati
([shoulders](https://www.pexels.com/photo/29865137/) and
[pushdown](https://www.pexels.com/photo/30672398/)) and Jonathan Santiago
([situp](https://www.pexels.com/photo/14008976/)).

## Exercise data & media

Sky obtains both through
[**hasaneyldrm/exercises-dataset**](https://github.com/hasaneyldrm/exercises-dataset), which
licenses them differently. Neither is covered by Sky's MIT license.

That dataset is itself a redistribution: the content originates from
[**ExerciseDB v1**](https://exercisedb.dev/) by **AscendAPI**. This is verifiable from
Sky's own data — the stored media filenames embed ExerciseDB's `exerciseId` (Sky's `0001` is
`0001-2gPfomN.jpg`; `2gPfomN` is ExerciseDB's id for "3/4 sit-up"), every metadata field matches,
and the instruction sentences are identical apart from stripped `Step:N ` prefixes. See
[issue #5](https://github.com/hasaneyldrm/exercises-dataset/issues/5) on that dataset.

### Metadata & instruction text

The exercise names, attributes and instructions (English in `frontend/src/lib/exercises-data.js`,
originally regenerated via `scripts/build-instructions.mjs`) originate from ExerciseDB v1 and
reach Sky through the dataset above, which distributes them under the MIT license reproduced below.

```
MIT License

Copyright (c) 2026 Hasan Emir Yıldırım

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation and data files (the "Software"),
to deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Images & animations — third-party, not covered by MIT

The exercise thumbnails (180×180) and animations are **not** covered by the dataset's MIT license above and
**not** by Sky's MIT license. Their ownership is currently **unresolved**, and this notice states this
plainly rather than guessing:

- The dataset attributes them to **© [Gym visual](https://gymvisual.com/)**, redistributed
  there with that rights holder's written permission — a permission granted to *that dataset* and
  **not transferable**.
- **ExerciseDB/AscendAPI** describes itself as "the original creator and owner" of this content and
  publishes its own [terms](https://exercisedb.io/faq), which permit self-hosting, bundling and
  commercial display, while prohibiting redistribution of the raw dataset or media as a standalone
  or competing content package.

These two claims contradict each other. **Sky does not redistribute the media**. It is not in
this repository, not in its history, and not in any published build. A self-hosted instance
downloads it from the dataset source on first run; the mobile and demo builds load it from a CDN
at runtime.

If you want to reuse the media — commercially or not — **clear it with the rights holder first**,
and keep any attribution that accompanies it intact.
