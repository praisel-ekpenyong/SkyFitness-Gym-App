import { readFileSync } from 'node:fs'
import { dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { cssRules, readTokens, selectorList, styleSheets, stripComments } from './test/design-css.js'
import { isComponentFile, sourceFiles } from './test/source-files.js'

const SRC = dirname(fileURLToPath(import.meta.url))
const tokens = readTokens()
const sheets = styleSheets()

const SIZE = Object.fromEntries(Object.entries(tokens.base)
  .filter(([k]) => k.startsWith('--fs-'))
  .map(([k, v]) => [k, parseFloat(v)]))
const WEIGHTS = new Set(['400', '500', '600', '700', '800'])
const READ = 'See the scale at the top of styles/tokens.css.'

function declsOf(prop, { skipTokens = true } = {}) {
  const out = []
  for (const { name, css } of sheets) {
    if (skipTokens && name === 'tokens.css') continue
    for (const r of cssRules(css)) for (const d of r.decls) {
      if (d.prop === prop) out.push({ ...d, where: `styles/${name}:${d.line} (${r.selector}${r.media ? ' in ' + r.media : ''})`, selector: r.selector, media: r.media })
    }
  }
  return out
}

const tokenOf = value => (/^var\((--fs-[\w-]+)\)$/.exec(value) || [])[1]
const capOf = value => (/^min\(var\((--[\w-]+)\), calc\(.*var\(--frame\).*var\(--em\)\)\)$/.exec(value) || [])[1]
const isIconSize = value => /^var\(--icon-(tab|big)\)$/.test(value)
const isSize = value => tokenOf(value) in SIZE || capOf(value) in SIZE || capOf(value) === '--big-max' || isIconSize(value)

describe('G2 type scale (styles/*.css)', () => {
  it('tokens.css holds at most 12 size tokens, each named by role and set in px', () => {
    const names = Object.keys(SIZE)
    expect(names.length, 'The size tokens are missing from styles/tokens.css (--fs-<role>: <n>px). ' + READ).toBeGreaterThan(0)
    expect(names.length, `${names.length} size tokens; the scale holds 12 at most. ${READ}`).toBeLessThanOrEqual(12)
    const bad = Object.entries(tokens.base).filter(([k, v]) => k.startsWith('--fs-') && (/\d/.test(k) || !/^\d+(\.\d+)?px$/.test(v)))
      .map(([k, v]) => `${k}: ${v}`)
    expect(bad, `Size tokens are named by role (--fs-body, not --fs-15) and hold a px value. ${READ}\n${bad.join('\n')}`).toEqual([])
    const sizes = Object.values(SIZE)
    expect(new Set(sizes).size, `Two size tokens share a value: ${JSON.stringify(SIZE)}`).toBe(sizes.length)
  })

  it('display sizes collapse onto five steps at most', () => {
    const display = Object.entries(SIZE).filter(([, v]) => v > 24)
    expect(display.length, `Display steps (above 24px): ${display.map(([k, v]) => `${k} ${v}px`).join(', ')}. Five at most. ${READ}`).toBeLessThanOrEqual(5)
  })

  it('every font-size outside tokens.css uses a size token', () => {
    const bad = declsOf('font-size').filter(d => !isSize(d.value))
      .map(d => `${d.where}: font-size: ${d.value}`)
    expect(bad, `Raw or unknown font sizes. Use var(--fs-<role>), or min(var(--fs-<role>), calc(...)) for a word that shrinks to fit its line; only styles/tokens.css holds px sizes. ${READ}\n${bad.join('\n')}`).toEqual([])
    const shorthand = declsOf('font').filter(d => d.value !== 'inherit').map(d => `${d.where}: font: ${d.value}`)
    expect(shorthand, `The font shorthand hides a size from the scale; set font-size with a token instead. ${READ}\n${shorthand.join('\n')}`).toEqual([])
  })

  it('a word that shrinks to fit is capped by a size token', () => {
    const caps = declsOf('--big-max')
    expect(caps.length, 'No --big-max found: the page headings set their largest size with it.').toBeGreaterThan(0)
    const bad = caps.filter(d => !(tokenOf(d.value) in SIZE)).map(d => `${d.where}: --big-max: ${d.value}`)
    expect(bad, `--big-max holds a size token. ${READ}\n${bad.join('\n')}`).toEqual([])
  })

  it('every font-weight is 400, 500, 600, 700 or 800', () => {
    const bad = declsOf('font-weight', { skipTokens: false }).filter(d => !WEIGHTS.has(d.value))
      .map(d => `${d.where}: font-weight: ${d.value}`)
    expect(bad, `Weights are 400 (long text), 500 (body), 600 (keys, names), 700 (figures), 800 (display). ${READ}\n${bad.join('\n')}`).toEqual([])
  })

  it('the set’s figures and the rest clock are the two largest things on the logging page, at 56px or more', () => {
    const size = d => SIZE[tokenOf(d.value) ?? capOf(d.value)]
    const figures = declsOf('font-size').filter(d => d.selector === '.bigf .numfit .num')
    expect(figures.length, 'No font-size found for .bigf .numfit .num (the open set’s figures)').toBeGreaterThan(0)
    for (const d of figures) expect(size(d), `${d.where}: the open set’s figures are read from the bench and stay at 56px or more. ${READ}`).toBeGreaterThanOrEqual(56)
    const clock = declsOf('font-size').filter(d => d.selector === '.tpanel .t')
    expect(clock.length, 'No font-size found for .tpanel .t (the rest clock)').toBeGreaterThan(0)
    for (const d of clock) expect(size(d), `${d.where}: the rest clock is as large as the set’s figures. ${READ}`).toBe(size(figures[0]))
  })

  it('no component sets font size or weight inline (JSX)', () => {
    const bad = []
    for (const p of sourceFiles(SRC).filter(isComponentFile)) {
      stripComments(readFileSync(p, 'utf8')).split('\n').forEach((line, i) => {
        if (/\bfont(Size|Weight)\b|font-(size|weight)\s*:/.test(line)) bad.push(`${relative(SRC, p)}:${i + 1}: ${line.trim()}`)
      })
    }
    expect(bad, `Type is set by class in styles/*.css, never inline, so the scale guard can see it. ${READ}\n${bad.join('\n')}`).toEqual([])
  })
})


const ACCENT_TOKENS = ['--acc', '--acc-2']
const COLOUR_READ = 'Yellow is work: the one thing to press next, what is done, and what got better (a gain or a Record). It is the only colour besides red, which removes something or says a number got worse.'

const WORK = {
  '.btn.go': 'press next: the one .go key on a screen',
  '.btn.go:active': 'press next: the .go key, pressed',
  '.btn.go:hover': 'press next: the .go key, hovered (desktop)',
  '.sw.on': 'done: a setting that is on',
  '.chk.on': 'done: the check key of a logged set',
  '.setline .chk.on .icn': 'done: a logged set in the Sets sheet',
  '.line .tick': 'done: a finished exercise, or the chosen row',
  '.wday.done i': 'done: a trained day in Today’s week strip',
  '.cal-d.trained': 'done: a trained calendar day',
  '.cal-d.trained:active': 'done: a trained calendar day, pressed',
  '.cal-d.trained:hover': 'done: a trained calendar day, hovered (desktop)',
  '.cal-legend i.done': 'done: the calendar legend',
  '.lad-b i': 'done: workout segments fill with logged work sets',
  '.tpanel .bar i': 'the running clock: rest left, or the hold itself',
  '.line.paired::before': 'work: the bar that ties a superset together',
  '.ex-line .saved': 'done: an exercise the lifter saved',
  '.hm-c.l1': 'data: the training heatmap',
  '.hm-c.l2': 'data: the training heatmap',
  '.hm-c.l3': 'data: the training heatmap',
  '.hm-c.l4': 'data: the training heatmap',
  '.mrow .bar i': 'data: volume per muscle',
  '.wd-split i': 'data: each region’s share of the workout',
  '.meter i': 'data: progress toward a level or a range',
  '.climb-bar i': 'data: how far a lift has come toward its next strength level',
  '.bm-m.l1': 'data: the muscle chart',
  '.bm-m.l2': 'data: the muscle chart',
  '.bm-m.l3': 'data: the muscle chart',
  '.bm-m.l4': 'data: the muscle chart',
  '.bodymap .bm-m.sel': 'data: the muscle picked on the chart',
  '.bodymap.picking .bm-m.sel': 'data: the muscle picked on the chart',
  '.neon': 'better: the word or number that improved, or the state of the current set',
  '.log-note.neon': 'better: the milestone of the set just logged',
  '.pi-body.up .icn': 'better: a prescription that adds load, its arrow only',
  '.record': 'better: a Record',
  '.pr': 'better: a Record badge',
}

const WORK_JS = [
  { file: 'components/LineChart.tsx', has: 'stopColor="var(--acc)"', why: 'data: the fill under the line' },
  { file: 'components/LineChart.tsx', has: 'stroke="var(--acc)"', why: 'data: the line' },
  { file: 'components/LineChart.tsx', has: 'fill="var(--acc)"', why: 'data: the points' },
  { file: 'sheets/history.tsx', has: "ahead: 'var(--acc)'", why: 'better: a month ahead of the last' },
  { file: 'components/goal-delta-color.ts', has: "return 'var(--acc)'", why: 'better: a body-weight change toward the goal' },
]

const tokenUses = (value, family) => [...value.matchAll(/--[\w-]+/g)].map(m => m[0]).filter(n => family.includes(n))

function cssUses(family) {
  const out = []
  for (const { name, css } of sheets) {
    if (name === 'tokens.css') continue
    for (const r of cssRules(css)) for (const d of r.decls) {
      const used = tokenUses(d.value, family)
      if (!used.length) continue
      for (const sel of selectorList(r.selector)) {
        out.push({ sel, used, where: `styles/${name}:${d.line} (${sel}${r.media ? ' in ' + r.media : ''}): ${d.prop}: ${d.value}` })
      }
    }
  }
  return out
}

function jsUses(family) {
  const out = []
  for (const p of sourceFiles(SRC)) {
    stripComments(readFileSync(p, 'utf8')).split('\n').forEach((line, i) => {
      const used = tokenUses(line, family)
      if (used.length) out.push({ file: relative(SRC, p), line, used, where: `${relative(SRC, p)}:${i + 1}: ${line.trim()}` })
    })
  }
  return out
}

describe('G2 colour meaning: yellow is work, and there is no second accent', () => {
  const families = [
    { name: 'accent', tokens: ACCENT_TOKENS, css: WORK, js: WORK_JS, list: 'WORK', means: 'yellow means work' },
  ]

  it('tokens.css names no other hue than yellow and red', () => {
    const hued = Object.entries(tokens.base).filter(([, v]) => /^#[0-9a-f]{6}$/i.test(v)).filter(([, v]) => {
      const [r, g, b] = [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16))
      return Math.max(r, g, b) - Math.min(r, g, b) > 8
    }).map(([k]) => k)
    expect(hued, 'A new colour needs a meaning yellow and red do not have.').toEqual(['--red', '--red-text', '--acc', '--acc-2'])
  })

  for (const f of families) {
    it(`${f.name} tokens (${f.tokens.join(', ')}) colour only allowlisted selectors in styles/*.css`, () => {
      const bad = cssUses(f.tokens).filter(u => !Object.hasOwn(f.css, u.sel)).map(u => u.where)
      expect(bad, `These colour something that is not on the ${f.list} list: ${f.means}; anything else is ink (--label, --label-2, --label-3). If it truly is that use, add the selector to ${f.list} in src/design-lint.test.js with the use it is. ${COLOUR_READ}\n${bad.join('\n')}`).toEqual([])
    })

    it(`${f.name} tokens appear in JS/JSX only on allowlisted lines`, () => {
      const bad = jsUses(f.tokens).filter(u => !f.js.some(a => a.file === u.file && u.line.includes(a.has))).map(u => u.where)
      expect(bad, `Inline colour with ${f.tokens.join('/')} outside the ${f.list}_JS list: ${f.means}. Prefer a class in styles/*.css; if the line truly is that use, add it to ${f.list}_JS with the use it is. ${COLOUR_READ}\n${bad.join('\n')}`).toEqual([])
    })

    it(`every ${f.list} entry still matches a use (no stale allowlist)`, () => {
      const usedSel = new Set(cssUses(f.tokens).map(u => u.sel))
      const js = jsUses(f.tokens)
      const stale = [
        ...Object.keys(f.css).filter(s => !usedSel.has(s)).map(s => `${f.list}: "${s}" (${f.css[s]})`),
        ...f.js.filter(a => !js.some(u => u.file === a.file && u.line.includes(a.has))).map(a => `${f.list}_JS: ${a.file} "${a.has}" (${a.why})`),
      ]
      expect(stale, `These allowlist entries no longer match any ${f.name} colour; remove them from src/design-lint.test.js.\n${stale.join('\n')}`).toEqual([])
    })
  }
})

describe('G2 destructive words are red', () => {
  for (const selector of ['.textkey.red', '.menu .line.red']) {
    it(`${selector} is --red-text`, () => {
      const red = declsOf('color').filter(d => selectorList(d.selector).includes(selector))
      expect(red.map(d => d.value), `${selector} colours Delete, Remove and Discard.`).toEqual(['var(--red-text)'])
    })
  }
})

describe('surfaces stay flat (styles/*.css)', () => {
  const FLOATS = new Set(['.center', '.toast-pill'])
  const BANNED = [/gradient\(/, /(^|\s)(backdrop-filter|text-shadow)\s*:/, /drop-shadow\(/, /url\(\s*['"]?https?:/, /@import\s+(url\()?\s*['"]?https?:/]
  const PHOTO_SHADE = /^\.photo(-[\w-]+)?(::after)? \{ (-webkit-mask-image: linear-gradient\(#000 |background: linear-gradient\()/
  const TAB_FADE = /^#tabbar::before \{ background: linear-gradient\(rgba\(5, 5, 5, 0\), var\(--bg\)\);/
  const GRADIENTS = { 'photos.css': PHOTO_SHADE, 'shell.css': TAB_FADE }
  const bannedIn = (css, allowed) => stripComments(css).split('\n').flatMap((line, i) => BANNED.some(b => b.test(line)) && !allowed?.test(line) ? [`${i + 1}: ${line.trim()}`] : [])
  const blurred = value => splitShadows(value).some(s => !/\binset\b/.test(s) && (parseFloat(s.trim().split(/\s+/)[2]) || 0) > 0)
  const splitShadows = value => value.split(/,(?![^(]*\))/)

  it('no gradient but the shade that keeps words readable on a photo and the fade above the tabs, no glass, glow or third-party asset', () => {
    expect(sheets.flatMap(({ name, css }) => bannedIn(css, GRADIENTS[name]).map(l => `styles/${name}:${l}`))).toEqual([])
    expect(bannedIn('.a { background: linear-gradient(red, blue) }\n.b { color: red }\n.c { backdrop-filter: blur(2px) }')).toHaveLength(2)
    expect(bannedIn('.card { background: linear-gradient(red, blue) }', PHOTO_SHADE)).toHaveLength(1)
    expect(bannedIn('#tabbar { background: linear-gradient(red, blue) }', TAB_FADE)).toHaveLength(1)
  })

  it('only a dialog or a toast casts a blurred shadow', () => {
    const cast = declsOf('box-shadow').filter(d => blurred(d.value) && !selectorList(d.selector).every(s => FLOATS.has(s)))
    expect(cast.map(d => d.where)).toEqual([])
    expect(blurred('0 2px 8px red')).toBe(true)
    expect(blurred('0 0 0 2px red, inset 0 0 8px red')).toBe(false)
  })
})
