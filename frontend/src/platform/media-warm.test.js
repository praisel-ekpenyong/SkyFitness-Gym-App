import { afterEach, describe, expect, it, vi } from 'vitest'
import { exercisesToWarm, warmArt } from './media-warm.js'
import { catalogueOf } from '../lib/catalogue.js'

const base = {
  routines: [
    { id: 'push', name: 'Push', ex: [{ id: '0025' }, { id: '0047' }] },
    { id: 'legs', name: 'Legs', ex: [{ id: '0043' }, { id: '0025' }] },
    { id: 'pull', name: 'Pull', ex: [{ id: '0027' }] },
  ],
  week: { 1: 'push', 3: 'legs' },
  dayPlan: {},
  active: null,
  workouts: [],
}

describe('exercisesToWarm', () => {
  it('takes the exercises of the coming week, soonest first, each once', () => {
    expect(exercisesToWarm(base, '2026-11-09')).toEqual(['0025', '0047', '0043'])
  })

  it('puts the workout in progress first', () => {
    const S = { ...base, active: { entries: [{ id: '0027' }, { id: '0025' }] } }
    expect(exercisesToWarm(S, '2026-11-09')).toEqual(['0027', '0025', '0047', '0043'])
  })

  it('stops at the cap, so one long plan cannot fill the art cache', () => {
    const many = { ...base, routines: [{ id: 'big', ex: Array.from({ length: 40 }, (_, i) => ({ id: String(i).padStart(4, '0') })) }], week: { 1: 'big' } }
    expect(exercisesToWarm(many, '2026-11-09', 12)).toHaveLength(12)
  })

  it('warms nothing for a profile with no plan and no workout', () => {
    expect(exercisesToWarm({ routines: [], week: {}, dayPlan: {}, active: null, workouts: [] }, '2026-11-09')).toEqual([])
  })

  it('reaches the exercise planned six days out, at the end of the coming week', () => {
    const S = {
      ...base,
      routines: [...base.routines, { id: 'sun', name: 'Sun', ex: [{ id: '0029' }] }],
      week: { ...base.week, 0: 'sun' },
    }
    expect(exercisesToWarm(S, '2026-11-09')).toEqual(['0025', '0047', '0043', '0029'])
  })

  it('does not reach a Day override eight days out, beyond the coming week', () => {
    const S = {
      ...base,
      routines: [...base.routines, { id: 'nextmon', name: 'Next', ex: [{ id: '0031' }] }],
      dayPlan: { '2026-11-16': 'nextmon' },
    }
    expect(exercisesToWarm(S, '2026-11-09')).toEqual(['0025', '0047', '0043'])
  })

  it('orders the coming week from a midweek start, soonest first', () => {
    expect(exercisesToWarm(base, '2026-11-11')).toEqual(['0043', '0025', '0047'])
  })

  it('warms nothing for a missing Profile', () => {
    expect(exercisesToWarm(null, '2026-11-09')).toEqual([])
  })

  it('ignores an Active workout carrying no entries and a Routine carrying no exercises', () => {
    const S = {
      ...base,
      active: { id: 'a1' },
      routines: [...base.routines, { id: 'noex', name: 'NoEx' }],
      week: { ...base.week, 2: 'noex' },
    }
    expect(exercisesToWarm(S, '2026-11-09')).toEqual(['0025', '0047', '0043'])
  })

  it('skips workout entries with no exercise id', () => {
    const S = { ...base, active: { entries: [{}, { id: '' }, { id: '0027' }] } }
    expect(exercisesToWarm(S, '2026-11-09')).toEqual(['0027', '0025', '0047', '0043'])
  })
})

describe('warmArt', () => {
  const ART_URLS = ['media/images/0001-2gPfomN.jpg', 'media/videos/0001-2gPfomN.gif']
  let fetchStub

  const stubBrowser = ({ onLine = true, controller = {} } = {}) => {
    fetchStub = vi.fn(async () => ({}))
    vi.stubGlobal('fetch', fetchStub)
    vi.stubGlobal('navigator', { onLine, serviceWorker: { controller } })
  }

  afterEach(() => { vi.unstubAllGlobals() })

  it('fetches the image and gif for each exercise, without credentials', async () => {
    stubBrowser()
    await warmArt(['0001'], catalogueOf([]))
    expect(fetchStub.mock.calls).toEqual(ART_URLS.map(url => [url, { mode: 'cors', credentials: 'omit' }]))
  })

  it('fetches nothing while the browser is offline', async () => {
    stubBrowser({ onLine: false })
    await warmArt(['0001'], catalogueOf([]))
    expect(fetchStub).not.toHaveBeenCalled()
  })

  it('fetches nothing without a service worker controller to serve the art', async () => {
    stubBrowser({ controller: null })
    await warmArt(['0001'], catalogueOf([]))
    expect(fetchStub).not.toHaveBeenCalled()
  })

  it('fetches nothing where there is no navigator at all', async () => {
    fetchStub = vi.fn(async () => ({}))
    vi.stubGlobal('fetch', fetchStub)
    vi.stubGlobal('navigator', undefined)
    await warmArt(['0001'], catalogueOf([]))
    expect(fetchStub).not.toHaveBeenCalled()
  })

  it('fetches nothing where the browser has no service worker at all', async () => {
    fetchStub = vi.fn(async () => ({}))
    vi.stubGlobal('fetch', fetchStub)
    vi.stubGlobal('navigator', { onLine: true })
    await warmArt(['0001'], catalogueOf([]))
    expect(fetchStub).not.toHaveBeenCalled()
  })

  it('skips an exercise the Catalogue does not know instead of fetching nothing', async () => {
    stubBrowser()
    await warmArt(['no-such-exercise'], catalogueOf([]))
    expect(fetchStub).not.toHaveBeenCalled()
  })

  it('still fetches the gif when the image fetch fails', async () => {
    fetchStub = vi.fn()
      .mockRejectedValueOnce(new Error('image unreachable'))
      .mockResolvedValue({})
    vi.stubGlobal('fetch', fetchStub)
    vi.stubGlobal('navigator', { onLine: true, serviceWorker: { controller: {} } })
    await warmArt(['0001'], catalogueOf([]))
    expect(fetchStub.mock.calls.map(([url]) => url)).toEqual(ART_URLS)
  })
})
