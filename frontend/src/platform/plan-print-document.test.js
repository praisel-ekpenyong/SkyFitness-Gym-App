import { sentenceCase } from '../lib/format.ts'
import { describe, it, expect } from 'vitest'
import { planPrintHTML } from './plan-print-document.ts'
import { EXDB } from '../lib/exercises.ts'

const BARBELL_BENCH = EXDB.find(e => e.bodyPart === 'chest' && e.eq === 'barbell')?.id || '0025'
const PUSH_UP = EXDB.find(e => e.eq === 'body weight')?.id || '0047'
const CARDIO = EXDB.find(e => e.bodyPart === 'cardio')?.id || '2330'

describe('planPrintHTML', () => {
  it('generates a self-contained HTML document with supersets and pagination styling', () => {
    const S = {
      unit: 'kg',
      routines: [
        {
          id: 'r1',
          name: 'Chest & Back Superset',
          ex: [
            { id: BARBELL_BENCH, sets: 3, reps: 10, weight: 80, group: 'sg-1' },
            { id: PUSH_UP, sets: 3, reps: 16, side: true, group: 'sg-1' },
            { id: CARDIO, sets: 1, min: 20, speed: 10 },
          ],
        },
      ],
      week: { 1: 'r1' },
    }

    const html = planPrintHTML(S, 'Alex')
    expect(html).toContain('<!doctype html>')
    expect(html).toContain('<title>Weekly Training Plan</title>')
    expect(html).toContain('<h1>Weekly Training Plan</h1>')
    expect(html).toContain('<h3 class="block">Week schedule</h3>')
    expect(html).toContain('<h3 class="block">Routines</h3>')
    expect(html).toContain('Made with Sky')
    expect(html).toContain('Chest &amp; Back Superset')
    expect(html).toContain('page-break-inside: avoid')
    expect(html).toContain('Superset')
    expect(html).toContain('20 min @ 10 km/h')
    expect(html).toContain('Alex')
  })

  it('prints a missing name as empty, not as the words null or undefined', () => {
    for (const name of [null, undefined]) {
      const html = planPrintHTML({
        unit: 'kg',
        routines: [{ id: 'r1', name, ex: [{ id: BARBELL_BENCH, sets: 3, reps: 10, weight: 80 }] }],
        week: {},
      })
      expect(html).toContain('<h2></h2>')
      expect(html).not.toContain('<h2>null</h2>')
      expect(html).not.toContain('<h2>undefined</h2>')
    }
  })

  it('renders placeholder when no routines exist', () => {
    const html = planPrintHTML({ routines: [] })
    expect(html).toContain('No routines yet.')
  })

  it('escapes markup in names', () => {
    const html = planPrintHTML({
      unit: 'kg',
      routines: [{ id: 'r1', name: 'A <B> "C" & D', ex: [{ id: BARBELL_BENCH, sets: 3, reps: 10, weight: 80 }] }],
      week: {},
    })
    expect(html).toContain('A &lt;B&gt; &quot;C&quot; &amp; D')
    expect(html).not.toContain('<B>')
  })

  it('marks rest days and joins the owner and date only when the owner is there', () => {
    const S = {
      unit: 'kg',
      routines: [{ id: 'r1', name: 'Push', ex: [{ id: BARBELL_BENCH, sets: 3, reps: 10, weight: 80 }] }],
      week: { 1: 'r1' },
    }
    const owned = planPrintHTML(S, 'Alex')
    expect(owned).toMatch(/Alex · \d{4}-\d{2}-\d{2}/)
    expect(owned).toContain('<span class="rest">Rest</span>')
    expect(owned.match(/class="rest"/g)).toHaveLength(6)
    expect(owned).toContain('<div class="w-r">Push</div>')
    expect(owned).toContain('</div><div class="w-row">')
    expect(planPrintHTML(S)).toMatch(/<div class="sub">\d{4}-\d{2}-\d{2}<\/div>/)
  })

  it('prints each routine section directly after the previous', () => {
    const html = planPrintHTML({
      unit: 'kg',
      routines: [
        { id: 'r1', name: 'One', ex: [{ id: BARBELL_BENCH, sets: 3, reps: 10, weight: 80 }] },
        { id: 'r2', name: 'Two', ex: [{ id: PUSH_UP, sets: 3, reps: 16 }] },
      ],
      week: {},
    })
    expect(html).toContain('</section><section class="routine">')
  })

  it('tags only a real superset group and shows each exercise body part', () => {
    const html = planPrintHTML({
      unit: 'kg',
      routines: [{
        id: 'r1',
        name: 'Mixed',
        ex: [
          { id: BARBELL_BENCH, sets: 3, reps: 10, weight: 80, group: 'sg-1' },
          { id: PUSH_UP, sets: 3, reps: 16, group: 'sg-1' },
          { id: CARDIO, sets: 1, min: 20 },
        ],
      }],
      week: {},
    })
    expect(html.match(/Superset/g)).toHaveLength(1)
    expect(html).toContain('<span class="part">chest</span>')
    expect(html.match(/class="part"/g)).toHaveLength(2)
    const nameOf = id => sentenceCase(EXDB.find(e => e.id === id)?.name)
    expect(html.indexOf('Superset')).toBeLessThan(html.indexOf(nameOf(BARBELL_BENCH)))
    expect(html).toContain(`${nameOf(CARDIO)}</div>`)
    expect(html).toContain('</div><div class="ex">')
    const ssItems = html.slice(html.indexOf('<div class="ss-items">'), html.indexOf(`</div></div><div class="ex"><div class="ex-n">${nameOf(CARDIO)}</div>`))
    expect(ssItems).toContain('</div><div class="ex">')
    expect(html).toContain(`</div></div><div class="ex"><div class="ex-n">${nameOf(CARDIO)}</div>`)
  })
})
