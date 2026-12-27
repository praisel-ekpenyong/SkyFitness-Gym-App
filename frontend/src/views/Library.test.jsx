// @vitest-environment happy-dom
import { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import Library from './Library.tsx'
import { useStore } from '../store/useStore.ts'
import { seedProfile } from '../test/seed-profile.js'
import { DEF } from '../lib/profile/index.ts'
import { useUI } from '../store/useUI.ts'
import { fireEvent, within } from '@testing-library/react'
import { EXDB } from '../lib/exercises.ts'
import { chipIn, chipNamesIn, lineNamed, linesIn, search } from '../test/library-queries.js'

const FILTER_CHIP_LABELS = [
  'Traps', 'Shoulders', 'Front delts', 'Side delts', 'Rear delts', 'Chest', 'Upper back',
  'Lats', 'Serratus', 'Biceps', 'Triceps', 'Forearms', 'Abs', 'Obliques', 'Lower back',
  'Glutes', 'Quads', 'Hamstrings', 'Adductors', 'Hip flexors', 'Calves', 'Shins', 'Cardio',
]

let container
let root
let sheetRoots = []

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useStore.getState().replaceState(JSON.parse(JSON.stringify(DEF)))
  useUI.setState({ sheets: [], library: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  for (const { sheetHost, sheetRoot } of [...sheetRoots].reverse()) {
    await act(async () => { sheetRoot.unmount() })
    sheetHost.remove()
  }
  sheetRoots = []
  if (root) await act(async () => { root.unmount() })
  if (container) container.remove()
  root = null
  container = null
  vi.restoreAllMocks()
})

const screen = () => within(container)
let goBack = () => {}
function Back() {
  const nav = useNavigate()
  useEffect(() => { goBack = () => { void nav(-1) } }, [nav])
  return null
}
const back = () => act(async () => { goBack() })
const render = async (at = '/library') => { await act(async () => { root.render(<MemoryRouter initialEntries={['/home', at]} initialIndex={1}><Library /><Back /></MemoryRouter>) }) }
const tap = name => fireEvent.click(screen().getByRole('button', { name }))
const renderSheet = async (index = 0) => {
  const sheetHost = document.createElement('div')
  document.body.appendChild(sheetHost)
  const sheetRoot = createRoot(sheetHost)
  sheetRoots.push({ sheetHost, sheetRoot })
  await act(async () => { sheetRoot.render(useUI.getState().sheets[index].render(() => {})) })
  return sheetHost
}

describe('Library, coming back from another tab', () => {
  const leave = async () => { await act(async () => { root.unmount() }); root = createRoot(container) }
  const pressed = () => within(container).getAllByRole('button', { pressed: true }).map(b => b.textContent)

  it('keeps the muscle picked and the place in the list', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    await render('/library?group=Back')
    await act(async () => { tap('Lats') })
    const picked = pressed()
    expect(picked).toContain('Lats')
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(1500)
    await leave()
    scrollTo.mockClear()
    await render('/library?group=Back')
    expect(pressed()).toEqual(picked)
    expect(scrollTo).toHaveBeenLastCalledWith(0, 1500)
    await act(async () => { tap(/All exercises/) })
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0)
  })

  it('keeps the search', async () => {
    await render()
    await search(container, 'bench press')
    expect(useUI.getState().library?.search).toBe('?find=1')
    await leave()
    await render('/library?find=1')
    expect(within(container).getByDisplayValue('bench press')).toBeTruthy()
  })

  it('starts fresh at any other address', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    await render('/library?group=Back')
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(1500)
    await leave()
    await render('/library?group=Chest')
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0)
  })
})

describe('Library, the way back from a body group', () => {
  it('returns to every group, and phone Back then leaves the page rather than reopening the group', async () => {
    await render()
    await act(async () => { tap(/^Chest/) })
    await act(async () => { tap('All exercises') })
    expect(screen().getByRole('heading', { level: 1, name: 'Exercises' })).toBeTruthy()
    expect(screen().queryByRole('button', { name: 'All exercises' })).toBeNull()
    await back()
    expect(screen().queryByRole('heading', { name: 'Chest' })).toBeNull()
  })

  it('also works when the group was opened by its address', async () => {
    await render('/library?group=Chest')
    expect(screen().getByRole('heading', { level: 1, name: 'Chest' })).toBeTruthy()
    await act(async () => { tap('All exercises') })
    expect(screen().getByRole('heading', { level: 1, name: 'Exercises' })).toBeTruthy()
  })
})

describe('Library browsing', () => {
  it('opens on the body groups with how many exercises each has, and opens a group', async () => {
    await render()
    expect(screen().getByRole('heading', { level: 1, name: 'Exercises' })).toBeTruthy()
    expect(linesIn(container)).toHaveLength(0)
    const chest = screen().getByRole('button', { name: /^Chest/ })
    const count = Number(chest.textContent.replace(/\D/g, ''))
    expect(count).toBeGreaterThan(40)

    fireEvent.click(chest)
    expect(screen().getByRole('heading', { level: 1, name: 'Chest' })).toBeTruthy()
    expect(screen().getByRole('textbox', { name: 'Search exercises' }).getAttribute('placeholder')).toBe(`Search ${count}`)
    expect(linesIn(container)).toHaveLength(40)
  })

  it('counts every exercise in the search box, your own included', async () => {
    const placeholder = () => screen().getByRole('textbox', { name: 'Search exercises' }).getAttribute('placeholder')
    await render()
    expect(placeholder()).toBe(`Search all ${EXDB.length.toLocaleString()}`)
    await act(async () => { seedProfile(s => { s.customEx = [{ id: 'c1', name: 'Mine', bodyPart: 'chest', tg: 'chest', custom: true }] }) })
    expect(placeholder()).toBe(`Search all ${(EXDB.length + 1).toLocaleString()}`)
  })

  it('falls back to the online picture when a bundled one is missing', async () => {
    await render('/library?group=Chest')
    const firstThumb = linesIn(container)[0].querySelector('img')
    expect(firstThumb.getAttribute('src')).toMatch(/^media\/images\/.+\.jpg$/)
    await act(async () => { firstThumb.dispatchEvent(new Event('error')) })
    expect(firstThumb.getAttribute('src')).toMatch(/^https:\/\/cdn\.jsdelivr\.net\/.+\.jpg$/)
  })

  it('Back clears a search before it leaves the page, and keeps the open group', async () => {
    await render('/library?group=Chest')
    await act(async () => { search(container, 'd'); search(container, 'di'); search(container, 'dip') })
    await back()
    expect(screen().getByRole('heading', { level: 1, name: 'Chest' })).toBeTruthy()
    expect(screen().queryByRole('button', { name: 'Clear' })).toBeNull()
    search(container, 'fly')
    await act(async () => { tap('Clear') })
    expect(screen().getByRole('heading', { level: 1, name: 'Chest' })).toBeTruthy()
    expect(linesIn(container)[0].getAttribute('aria-label')).toBe('barbell bench press')
  })

  it('says when no exercise matches every word, and offers to create it', async () => {
    await render()
    search(container, 'face pull')
    expect(screen().getByText('No exercise matches every word. These are the closest.')).toBeTruthy()
    expect(linesIn(container).length).toBeGreaterThan(0)
    expect(screen().getByRole('button', { name: 'Create your own exercise' })).toBeTruthy()
    search(container, 'lat pulldown')
    expect(screen().queryByText(/These are the closest/)).toBeNull()
  })

  it('searches by keyword, and clearing goes back to the groups', async () => {
    await render()
    expect(screen().queryByRole('button', { name: 'Clear' })).toBeNull()
    search(container, 'bench press')
    expect(screen().getByRole('heading', { level: 1, name: 'Results' })).toBeTruthy()
    expect(lineNamed(container, 'bench press')).toBeTruthy()

    tap('Clear')
    expect(screen().getByRole('textbox', { name: 'Search exercises' }).value).toBe('')
    expect(screen().getByRole('button', { name: /^Chest/ })).toBeTruthy()
  })

  it('finds exercises by their main and other muscles', async () => {
    await render()
    search(container, 'triceps')
    expect(linesIn(container).some(line => /pushdown|extension/i.test(line.getAttribute('aria-label')))).toBe(true)
    while (screen().queryByRole('button', { name: 'Show more' }) && !lineNamed(container, 'barbell bench press')) tap('Show more')
    const bench = lineNamed(container, 'barbell bench press')
    expect(bench.textContent).toContain('Chest, also triceps')
  })
})

describe('Library saved and own exercises', () => {
  it('initializes favorites as an empty array in DEF schema', () => {
    expect(DEF.favorites).toEqual([])
    expect(useStore.getState().S.favorites).toEqual([])
  })

  it('lists the starred exercises under Saved, searches in them, and drops one unstarred', async () => {
    seedProfile(s => { s.favorites = ['0001', '0002'] })
    await render()
    tap('Saved')
    expect(screen().getByRole('button', { name: 'Saved' }).getAttribute('aria-current')).toBe('page')
    expect(linesIn(container)).toHaveLength(2)
    search(container, 'sit-up')
    expect(linesIn(container)).toHaveLength(1)
    tap('Clear')
    await act(async () => { useStore.getState().actProfile({ type: 'toggleFavorite', id: '0001' }) })
    expect(linesIn(container)).toHaveLength(1)
  })

  it.each([
    ['favorites', 'Search saved exercises', 'Nothing saved matches “curl”.', false],
    ['own', 'Search your exercises', 'None of your exercises match “curl”.', true],
  ])('says it searches only the %s exercises, and offers to search them all when none match', async (scope, placeholder, none, creates) => {
    seedProfile(s => {
      s.favorites = ['0025']
      s.customEx = [{ id: 'c1', name: 'Mine', bodyPart: 'chest', tg: 'chest', custom: true }]
    })
    await render('/library?show=' + scope)
    expect(screen().getByRole('textbox', { name: 'Search exercises' }).getAttribute('placeholder')).toBe(placeholder)

    search(container, 'curl')
    expect(screen().getByText(none)).toBeTruthy()
    expect(!!screen().queryByRole('button', { name: 'Create exercise' })).toBe(creates)

    tap('Search all exercises')
    expect(screen().getByRole('button', { name: 'All' }).getAttribute('aria-current')).toBe('page')
    expect(screen().getByDisplayValue('curl')).toBeTruthy()
    expect(linesIn(container).length).toBeGreaterThan(10)
  })

  it('says how to save one when none is saved', async () => {
    await render('/library?show=favorites')
    expect(screen().getByText('Tap the star on an exercise to save it here.')).toBeTruthy()
  })

  it('says nothing saved fits the muscle chosen, and shows every muscle again', async () => {
    seedProfile(s => { s.favorites = ['0025'] })
    await render('/library?show=favorites')
    fireEvent.click(chipIn(container, 'Calves'))
    expect(screen().getByText('Nothing saved for calves.')).toBeTruthy()
    expect(screen().queryByRole('button', { name: 'Create exercise' })).toBeNull()
    tap('Show all muscles')
    expect(linesIn(container)).toHaveLength(1)
  })

  it('puts a saved exercise first in its group and marks it', async () => {
    seedProfile(s => { s.favorites = ['0025'] })
    await render('/library?group=Chest')
    expect(linesIn(container)[0].getAttribute('aria-label')).toBe('barbell bench press')
    expect(within(linesIn(container)[0]).getByLabelText('Saved')).toBeTruthy()
    expect(within(linesIn(container)[1]).queryByLabelText('Saved')).toBeNull()
  })

  it('lists only your own exercises under Yours', async () => {
    seedProfile(s => { s.customEx = [{ id: 'c-no-eq', name: 'Plain Press', bodyPart: 'chest', tg: 'chest', custom: true }] })
    await render()
    tap('Yours')
    expect(linesIn(container).map(line => line.getAttribute('aria-label'))).toEqual(['Plain Press'])
    expect(within(lineNamed(container, 'Plain Press')).getByText('Chest')).toBeTruthy()
  })
})

describe('Library pagination', () => {
  it('show more reveals forty more exercises at a time', async () => {
    await render('/library?group=Chest')
    expect(linesIn(container)).toHaveLength(40)
    tap('Show more')
    expect(linesIn(container)).toHaveLength(80)
    tap('Show more')
    expect(linesIn(container)).toHaveLength(120)
  })

  it('shows no Show more when the results exactly fill the page', async () => {
    seedProfile(s => { s.favorites = EXDB.slice(0, 40).map(e => e.id) })
    await render('/library?show=favorites')
    expect(linesIn(container)).toHaveLength(40)
    expect(screen().queryByRole('button', { name: 'Show more' })).toBeNull()
  })

  it('a new search, a cleared one and another group each start on the first page', async () => {
    await render('/library?group=Chest')
    tap('Show more')
    search(container, 'press')
    expect(linesIn(container)).toHaveLength(40)
    tap('Show more')
    expect(linesIn(container).length).toBeGreaterThan(40)
    tap('Clear')
    expect(linesIn(container)).toHaveLength(40)
    tap('Show more')
    tap('All')
    tap(/^Shoulders/)
    expect(linesIn(container)).toHaveLength(40)
  })
})

describe('Library filter chips', () => {
  const on = name => chipIn(container, name).getAttribute('aria-pressed') === 'true'

  it('offers every muscle in a fixed order over a search of everything', async () => {
    await render()
    search(container, 'a')
    const chips = chipNamesIn(container)
    expect(chips[0]).toBe('All muscles')
    expect(chips.filter(c => FILTER_CHIP_LABELS.includes(c))).toEqual(FILTER_CHIP_LABELS)
  })

  it('offers only the muscles of the group that is open', async () => {
    await render('/library?group=Back')
    const chips = chipNamesIn(container)
    expect(chips).toContain('Lats')
    expect(chips).not.toContain('Chest')
    expect(chips).not.toContain('Quads')
  })

  it('a muscle chip clears the equipment choice and returns to the first page', async () => {
    await render()
    search(container, 'e')
    fireEvent.click(chipIn(container, 'Barbell'))
    tap('Show more')
    expect(linesIn(container)).toHaveLength(80)

    fireEvent.click(chipIn(container, 'Chest'))
    expect([on('Chest'), on('All muscles'), on('Any equipment'), on('Barbell')]).toEqual([true, false, true, false])
    expect(linesIn(container)).toHaveLength(40)
    expect(linesIn(container).every(line => within(line).queryAllByText(/^(Chest\b|.*also chest)/).length > 0)).toBe(true)

    fireEvent.click(chipIn(container, 'Barbell'))
    fireEvent.click(chipIn(container, 'All muscles'))
    expect([on('All muscles'), on('Any equipment')]).toEqual([true, true])
  })

  it('an equipment chip filters to that equipment, and Any equipment undoes it, each from the first page', async () => {
    const barbell = new Set(EXDB.filter(e => e.eq === 'barbell').map(e => e.name))
    await render('/library?group=Chest')
    tap('Show more')
    fireEvent.click(chipIn(container, 'Barbell'))
    expect([on('Barbell'), on('Any equipment')]).toEqual([true, false])
    expect(linesIn(container).length).toBeLessThanOrEqual(40)
    expect(linesIn(container).every(line => barbell.has(line.getAttribute('aria-label')))).toBe(true)

    fireEvent.click(chipIn(container, 'Any equipment'))
    expect([on('Barbell'), on('Any equipment')]).toEqual([false, true])
    expect(linesIn(container)).toHaveLength(40)
  })

  it('shows the equipment chips only when the results offer more than one equipment', async () => {
    await render()
    search(container, 'sled')
    expect(linesIn(container)).toHaveLength(16)
    expect(chipIn(container, 'Hammer')).toBeTruthy()

    fireEvent.click(chipIn(container, 'Shins'))
    expect(screen().queryByRole('button', { name: 'Any equipment' })).toBeNull()
    expect(screen().getByRole('group', { name: 'Equipment' })).toBeTruthy()
  })
})

describe('Library exercise lines and sheets', () => {
  it('shows the most reps done without added weight, with its unit', async () => {
    const workouts = [{ id: 'w', date: '2026-01-01', start: 1, entries: [{ id: '0251', target: { sets: 1, reps: 12 }, sets: [{ weight: 0, r: 14, done: true }] }] }]
    useStore.getState().replaceState(/** @type {any} */ ({ ...structuredClone(DEF), workouts, favorites: ['0251'] }))
    await render('/library?show=favorites')
    expect(screen().getAllByRole('button').map(b => b.textContent).filter(text => text?.includes('14reps'))).toHaveLength(1)
  })

  it('shows no muscle filters over an empty Yours page', async () => {
    await render('/library?show=own')
    expect(screen().queryByRole('group', { name: 'Muscle' })).toBeNull()
  })

  it('makes every line a real button that opens the exercise', async () => {
    await render()
    search(container, 'bench press')
    const line = lineNamed(container, 'barbell bench press')
    expect(line.tagName).toBe('BUTTON')
    fireEvent.click(line)
    expect(useUI.getState().sheets).toHaveLength(1)
    const sheetHost = await renderSheet()
    expect(within(sheetHost).getByRole('heading', { name: 'barbell bench press' })).toBeTruthy()
  })

  it('shows the logged best on a line and no zero on the others', async () => {
    seedProfile(s => {
      s.workouts = [{ id: 'w1', date: '2026-02-15', entries: [{ id: '0025', sets: [{ done: true, weight: 100, r: 1 }] }] }]
    })
    await render()
    search(container, 'bench press')
    expect(within(lineNamed(container, 'barbell bench press')).getByText('100')).toBeTruthy()
    expect(within(lineNamed(container, 'band bench press')).queryByText(/^\d+$/)).toBeNull()
  })

  it('says nothing matches, and offers to create it with the trimmed search as its name', async () => {
    await render()
    search(container, '  zzzzzz  ')
    expect(linesIn(container)).toHaveLength(0)
    expect(screen().getByText(/^Nothing matches/)).toBeTruthy()
    expect(screen().queryByRole('button', { name: 'Show more' })).toBeNull()
    expect(screen().queryByRole('button', { name: 'Any equipment' })).toBeNull()

    tap('Create exercise')
    const formHost = await renderSheet()
    expect(within(formHost).getByRole('textbox', { name: 'Exercise name' }).value).toBe('zzzzzz')
  })

  it('creating an exercise from the groups opens its page', async () => {
    await render()
    tap('Create your own exercise')
    const formHost = await renderSheet()
    fireEvent.change(within(formHost).getByRole('textbox', { name: 'Exercise name' }), { target: { value: 'sled' } })
    fireEvent.click(within(formHost).getByRole('button', { name: 'Chest' }))
    fireEvent.click(within(formHost).getByRole('button', { name: 'Create exercise' }))

    expect(useStore.getState().S.customEx.map(e => e.name)).toEqual(['sled'])
    expect(useUI.getState().sheets).toHaveLength(2)
    const detailHost = await renderSheet(1)
    expect(within(detailHost).getByRole('heading', { name: 'sled' })).toBeTruthy()
  })

  it('falls back to the raw target and body part when an exercise has no known primary muscle', async () => {
    seedProfile(s => {
      s.customEx = [
        { id: 'c-tgfb', name: 'Fallbacktg lift', tg: 'mysterymuscle', bodyPart: '', eq: 'custom', custom: true },
        { id: 'c-bpfb', name: 'Fallbackbp lift', tg: '', bodyPart: 'mystery part', eq: 'custom', custom: true },
        { id: 'c-prim', name: 'Primarypick lift', tg: 'quads', bodyPart: 'upper legs', eq: 'custom', custom: true },
      ]
    })
    await render('/library?show=own')
    expect(lineNamed(container, 'Fallbacktg lift').textContent).toContain('Mysterymuscle')
    expect(lineNamed(container, 'Fallbackbp lift').textContent).toContain('Mystery part')
    expect(lineNamed(container, 'Primarypick lift').textContent).toContain('Quads')
  })
})
