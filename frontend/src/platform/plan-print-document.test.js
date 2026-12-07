import { describe, it, expect } from 'vitest'
import { planPrintHTML } from './plan-print-document.js'
import { EXDB } from '../lib/exercises.js'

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
    expect(html).toContain('Weekly Training Plan')
    expect(html).toContain('Chest &amp; Back Superset')
    expect(html).toContain('page-break-inside: avoid')
    expect(html).toContain('Superset')
    expect(html).toContain('20 min @ 10 km/h')
    expect(html).toContain('Alex')
  })

  it('renders placeholder when no routines exist', () => {
    const html = planPrintHTML({ routines: [] })
    expect(html).toContain('No routines yet.')
  })
})
