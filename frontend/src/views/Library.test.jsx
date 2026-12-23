// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import Library from './Library.jsx'
import { useStore } from '../store/useStore.ts'
import { seedProfile } from '../test/seed-profile.js'
import { DEF } from '../lib/profile/index.ts'
import { useUI } from '../store/useUI.ts'
import { fireEvent, within } from '@testing-library/react'
import { EXDB } from '../lib/exercises.ts'
import { chipIn, chipNamesIn, search, tileNamed, tilesIn } from '../test/library-queries.js'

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
  useUI.setState({ sheets: [] })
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
const star = tile => within(tile).getByRole('button', { name: /favorites$/ })
const render = async () => { await act(async () => { root.render(<Library />) }) }
const renderSheet = async (index = 0) => {
  const sheetHost = document.createElement('div')
  document.body.appendChild(sheetHost)
  const sheetRoot = createRoot(sheetHost)
  sheetRoots.push({ sheetHost, sheetRoot })
  await act(async () => { sheetRoot.render(useUI.getState().sheets[index].render(() => {})) })
  return sheetHost
}
const createTile = () => screen().getByRole('button', { name: /Create your own exercise/ })

describe('Library view smoke tests', () => {
  it('renders exercise list with thumbnails and filters by body part', async () => {
    await render()

    expect(screen().getByRole('heading', { name: 'Exercises' })).toBeTruthy()
    expect(tilesIn(container)).toHaveLength(40)

    const firstThumb = container.querySelector('img')
    expect(firstThumb.getAttribute('src')).toMatch(/^media\/images\/.+\.jpg$/)
    await act(async () => { firstThumb.dispatchEvent(new Event('error')) })
    expect(firstThumb.getAttribute('src')).toMatch(/^https:\/\/cdn\.jsdelivr\.net\/.+\.jpg$/)

    fireEvent.click(chipIn(container, 'Chest'))
    expect(chipIn(container, 'Chest').getAttribute('aria-pressed')).toBe('true')
    expect(tilesIn(container).length).toBeGreaterThan(0)
  })

  it('searches exercises by keyword, updates list, and clears via clear button', async () => {
    await render()
    const box = screen().getByRole('textbox', { name: 'Search exercises' })
    expect(screen().queryByRole('button', { name: 'Clear' })).toBeNull()

    expect(tileNamed(container, 'bench press')).toBeUndefined()
    search(container, 'bench press')
    expect(tileNamed(container, 'bench press')).toBeTruthy()

    fireEvent.click(screen().getByRole('button', { name: 'Clear' }))
    expect(box.value).toBe('')
    expect(tilesIn(container)).toHaveLength(40)
  })

  it('initializes favorites as an empty array in DEF schema', () => {
    expect(Array.isArray(DEF.favorites)).toBe(true)
    expect(DEF.favorites).toEqual([])
    expect(Array.isArray(useStore.getState().S.favorites)).toBe(true)
  })

  it('puts the add-to-routine action after the star and toggles favorite state without opening the detail sheet', async () => {
    await render()

    const [row] = tilesIn(container)
    const starBtn = star(row)
    const addToRoutineButton = within(row).getByRole('button', { name: 'Add to a routine' })
    expect(starBtn.compareDocumentPosition(addToRoutineButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    expect(starBtn.getAttribute('aria-label')).toBe('Add to favorites')
    expect(useStore.getState().S.favorites).toEqual([])

    fireEvent.click(starBtn)
    expect(useStore.getState().S.favorites).toHaveLength(1)
    expect(starBtn.getAttribute('aria-label')).toBe('Remove from favorites')
    expect(useUI.getState().sheets).toHaveLength(0)

    fireEvent.click(starBtn)
    expect(useStore.getState().S.favorites).toEqual([])
    expect(starBtn.getAttribute('aria-label')).toBe('Add to favorites')
  })

  it('dynamically shows Favorites chip when favorites exist and filters list', async () => {
    seedProfile(s => { s.favorites = ['0001', '0002'] })
    await render()

    expect(chipNamesIn(container)[0]).toBe('Favorites (2)')
    fireEvent.click(chipIn(container, 'Favorites (2)'))
    expect(chipIn(container, 'Favorites (2)').getAttribute('aria-pressed')).toBe('true')
    expect(tilesIn(container)).toHaveLength(2)

    search(container, 'sit-up')
    expect(tilesIn(container)).toHaveLength(1)

    await act(async () => { for (const id of ['0001', '0002']) useStore.getState().actProfile({ type: 'toggleFavorite', id }) })
    expect(chipNamesIn(container).some(name => name.startsWith('Favorites'))).toBe(false)
  })

  it('gracefully falls back to All when the last favorite is unstarred while on the Favorites filter', async () => {
    seedProfile(s => { s.favorites = ['0001'] })
    await render()

    fireEvent.click(chipIn(container, 'Favorites (1)'))
    expect(tilesIn(container)).toHaveLength(1)

    fireEvent.click(star(tilesIn(container)[0]))
    expect(useStore.getState().S.favorites).toEqual([])
    expect(chipIn(container, 'All').getAttribute('aria-pressed')).toBe('true')
    expect(tilesIn(container)).toHaveLength(40)
  })

  it('renders All, then the muscle filter chips with literal labels in a fixed order', async () => {
    await render()
    const chips = chipNamesIn(container)
    expect(chips[0]).toBe('All')
    expect(chips.filter(c => FILTER_CHIP_LABELS.includes(c))).toEqual(FILTER_CHIP_LABELS)
  })

  it('surfaces secondary compound movements with inline secondary badges when a muscle filter is selected', async () => {
    await render()
    fireEvent.click(chipIn(container, 'Triceps'))

    const bench = tileNamed(container, 'bench press')
    expect(within(bench).getByText(/Secondary: Triceps/)).toBeTruthy()
  })

  it('searches exercises matching primary and secondary muscle names', async () => {
    await render()
    search(container, 'triceps')

    expect(tilesIn(container).length).toBeGreaterThan(5)
    expect(tilesIn(container).some(tile => /pushdown|extension/i.test(tile.getAttribute('aria-label')))).toBe(true)

    const showMore = screen().queryByRole('button', { name: 'Show more' })
    if (showMore) fireEvent.click(showMore)

    const bench = tileNamed(container, 'bench press')
    expect(within(bench).getByText(/Secondary: Triceps/)).toBeTruthy()
    expect(bench.textContent.toLowerCase()).toContain('chest')
  })
})

describe('Library pagination', () => {
  it('show more reveals forty more exercises at a time', async () => {
    await render()
    expect(screen().getByText(/^\d[\d.,]* exercises with animations$/)).toBeTruthy()
    expect(screen().getByRole('textbox', { name: 'Search exercises' }).getAttribute('placeholder')).toBe('Search…')
    expect(chipIn(container, 'All').getAttribute('aria-pressed')).toBe('true')
    expect(tilesIn(container)).toHaveLength(40)

    fireEvent.click(screen().getByRole('button', { name: 'Show more' }))
    expect(tilesIn(container)).toHaveLength(80)

    fireEvent.click(screen().getByRole('button', { name: 'Show more' }))
    expect(tilesIn(container)).toHaveLength(120)
  })

  it('shows no Show more when the results exactly fill the page', async () => {
    seedProfile(s => { s.favorites = EXDB.slice(0, 40).map(e => e.id) })
    await render()

    fireEvent.click(chipIn(container, 'Favorites (40)'))
    expect(tilesIn(container)).toHaveLength(40)
    expect(screen().queryByRole('button', { name: 'Show more' })).toBeNull()
  })

  it('typing a new search returns to the first page of results', async () => {
    await render()
    fireEvent.click(screen().getByRole('button', { name: 'Show more' }))
    expect(tilesIn(container)).toHaveLength(80)

    search(container, 'press')
    expect(tilesIn(container)).toHaveLength(40)
  })

  it('clearing the search returns to the first page of results', async () => {
    await render()
    search(container, 'press')
    fireEvent.click(screen().getByRole('button', { name: 'Show more' }))
    expect(tilesIn(container)).toHaveLength(80)

    fireEvent.click(screen().getByRole('button', { name: 'Clear' }))
    expect(screen().getByRole('textbox', { name: 'Search exercises' }).value).toBe('')
    expect(tilesIn(container)).toHaveLength(40)
  })
})

describe('Library filter chips', () => {
  it('a muscle chip clears the equipment choice and returns to the first page', async () => {
    await render()
    fireEvent.click(chipIn(container, 'Barbell'))
    fireEvent.click(screen().getByRole('button', { name: 'Show more' }))
    expect(tilesIn(container)).toHaveLength(80)

    fireEvent.click(chipIn(container, 'Chest'))
    expect(chipIn(container, 'Chest').getAttribute('aria-pressed')).toBe('true')
    expect(chipIn(container, 'Any equipment').getAttribute('aria-pressed')).toBe('true')
    expect(chipIn(container, 'Barbell').getAttribute('aria-pressed')).toBe('false')
    expect(tilesIn(container)).toHaveLength(40)
  })

  it('the All chip clears the muscle and equipment choices and returns to the first page', async () => {
    await render()
    fireEvent.click(chipIn(container, 'Shoulders'))
    fireEvent.click(chipIn(container, 'Body weight'))
    fireEvent.click(screen().getByRole('button', { name: 'Show more' }))
    expect(tilesIn(container)).toHaveLength(80)
    expect(chipIn(container, 'All').getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(chipIn(container, 'All'))
    expect(chipIn(container, 'All').getAttribute('aria-pressed')).toBe('true')
    expect(chipIn(container, 'Shoulders').getAttribute('aria-pressed')).toBe('false')
    expect(chipIn(container, 'Any equipment').getAttribute('aria-pressed')).toBe('true')
    expect(chipIn(container, 'Body weight').getAttribute('aria-pressed')).toBe('false')
    expect(tilesIn(container)).toHaveLength(40)
  })

  it('the Favorites chip clears the equipment choice and returns to the first page', async () => {
    seedProfile(s => { s.favorites = EXDB.slice(0, 45).map(e => e.id) })
    await render()
    expect(chipIn(container, 'Favorites (45)').getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(chipIn(container, 'Body weight'))
    fireEvent.click(screen().getByRole('button', { name: 'Show more' }))
    expect(tilesIn(container)).toHaveLength(80)

    fireEvent.click(chipIn(container, 'Favorites (45)'))
    expect(chipIn(container, 'Favorites (45)').getAttribute('aria-pressed')).toBe('true')
    expect(chipIn(container, 'Any equipment').getAttribute('aria-pressed')).toBe('true')
    expect(chipIn(container, 'Body weight').getAttribute('aria-pressed')).toBe('false')
    expect(tilesIn(container)).toHaveLength(40)
  })

  it('an equipment chip filters to that equipment and returns to the first page', async () => {
    await render()
    fireEvent.click(screen().getByRole('button', { name: 'Show more' }))
    expect(tilesIn(container)).toHaveLength(80)

    fireEvent.click(chipIn(container, 'Barbell'))
    expect(chipIn(container, 'Barbell').getAttribute('aria-pressed')).toBe('true')
    expect(chipIn(container, 'Any equipment').getAttribute('aria-pressed')).toBe('false')
    expect(tilesIn(container)).toHaveLength(40)
    expect(tilesIn(container).every(tile => tile.textContent.includes('· Barbell'))).toBe(true)
  })

  it('the Any equipment chip clears the equipment choice and returns to the first page', async () => {
    await render()
    fireEvent.click(chipIn(container, 'Barbell'))
    fireEvent.click(screen().getByRole('button', { name: 'Show more' }))
    expect(tilesIn(container)).toHaveLength(80)

    fireEvent.click(chipIn(container, 'Any equipment'))
    expect(chipIn(container, 'Any equipment').getAttribute('aria-pressed')).toBe('true')
    expect(chipIn(container, 'Barbell').getAttribute('aria-pressed')).toBe('false')
    expect(tilesIn(container)).toHaveLength(40)
  })

  it('shows the equipment chips only when the results offer more than one equipment', async () => {
    await render()
    expect(chipIn(container, 'Any equipment')).toBeTruthy()

    fireEvent.click(chipIn(container, 'Shins'))
    expect(tilesIn(container)).toHaveLength(1)
    expect(screen().queryByRole('button', { name: 'Any equipment' })).toBeNull()
    expect(screen().queryByRole('button', { name: 'Smith machine' })).toBeNull()

    fireEvent.click(chipIn(container, 'All'))
    search(container, 'sled')
    expect(tilesIn(container)).toHaveLength(16)
    expect(chipIn(container, 'Any equipment')).toBeTruthy()
    expect(chipIn(container, 'Hammer')).toBeTruthy()
  })
})

describe('Library exercise tiles and sheets', () => {
  it('clicking an exercise tile opens its detail sheet', async () => {
    await render()
    search(container, 'bench press')
    const tile = tileNamed(container, 'barbell bench press')

    fireEvent.click(within(tile).getByText('barbell bench press'))
    expect(useUI.getState().sheets).toHaveLength(1)
    const sheetHost = await renderSheet()
    expect(within(sheetHost).getByRole('heading', { level: 3, name: 'barbell bench press' })).toBeTruthy()
  })

  it('opens an exercise tile with Enter or Space, ignores other keys, and ignores keys bubbled from inside the tile', async () => {
    await render()
    search(container, 'bench press')
    const tile = tileNamed(container, 'barbell bench press')

    expect(fireEvent.keyDown(star(tile), { key: 'Enter' })).toBe(true)
    expect(useUI.getState().sheets).toHaveLength(0)

    expect(fireEvent.keyDown(tile, { key: 'a' })).toBe(true)
    expect(useUI.getState().sheets).toHaveLength(0)

    expect(fireEvent.keyDown(tile, { key: 'Enter' }), 'the key press is claimed, so Space does not scroll the page').toBe(false)
    expect(useUI.getState().sheets).toHaveLength(1)

    useUI.setState({ sheets: [] })
    expect(fireEvent.keyDown(tile, { key: ' ' })).toBe(false)
    expect(useUI.getState().sheets).toHaveLength(1)
  })

  it('the Add to a routine button on a tile opens only the add sheet', async () => {
    await render()
    search(container, 'bench press')
    const tile = tileNamed(container, 'barbell bench press')

    fireEvent.click(within(tile).getByRole('button', { name: 'Add to a routine' }))
    expect(useUI.getState().sheets).toHaveLength(1)
    const sheetHost = await renderSheet()
    expect(within(sheetHost).getByRole('heading', { name: 'Add “barbell bench press”' })).toBeTruthy()
  })

  it('the create tile opens the create form prefilled with the trimmed search', async () => {
    await render()
    search(container, '  sled  ')

    expect(createTile().textContent).toContain('Name it and choose a primary muscle; secondary muscles are optional. No animation.')
    fireEvent.click(createTile())
    expect(useUI.getState().sheets).toHaveLength(1)
    const sheetHost = await renderSheet()
    expect(within(sheetHost).getByRole('heading', { level: 3, name: 'Create your own exercise' })).toBeTruthy()
    expect(within(sheetHost).getByRole('textbox', { name: 'Exercise name' }).value).toBe('sled')
  })

  it('opens the create tile with Enter or Space and ignores other keys', async () => {
    await render()
    search(container, '  sled  ')

    expect(fireEvent.keyDown(createTile(), { key: 'a' })).toBe(true)
    expect(useUI.getState().sheets).toHaveLength(0)

    expect(fireEvent.keyDown(createTile(), { key: 'Enter' })).toBe(false)
    expect(useUI.getState().sheets).toHaveLength(1)
    const sheetHost = await renderSheet()
    expect(within(sheetHost).getByRole('textbox', { name: 'Exercise name' }).value).toBe('sled')

    fireEvent.click(within(sheetHost).getByRole('button', { name: 'Chest' }))
    fireEvent.click(within(sheetHost).getByRole('button', { name: 'Create exercise' }))
    expect(useUI.getState().sheets).toHaveLength(2)
    const detailHost = await renderSheet(1)
    expect(within(detailHost).getByRole('heading', { level: 3, name: 'sled' })).toBeTruthy()

    useUI.setState({ sheets: [] })
    expect(fireEvent.keyDown(createTile(), { key: ' ' })).toBe(false)
    expect(useUI.getState().sheets).toHaveLength(1)
  })

  it('creating an exercise from the create tile opens its detail sheet', async () => {
    await render()
    search(container, '  sled  ')
    fireEvent.click(createTile())
    const formHost = await renderSheet()

    fireEvent.click(within(formHost).getByRole('button', { name: 'Chest' }))
    fireEvent.click(within(formHost).getByRole('button', { name: 'Create exercise' }))

    expect(useStore.getState().S.customEx.map(e => e.name)).toEqual(['sled'])
    expect(useUI.getState().sheets).toHaveLength(2)
    const detailHost = await renderSheet(1)
    expect(within(detailHost).getByRole('heading', { level: 3, name: 'sled' })).toBeTruthy()
  })
})

describe('Library tile subtitles and empty state', () => {
  it('puts a favourited exercise first in the unfiltered list', async () => {
    seedProfile(s => { s.favorites = ['0025'] })
    await render()

    expect(tilesIn(container)[0].getAttribute('aria-label')).toBe('barbell bench press')
  })

  it('shows the logged best weight on a tile and no zero best on unlogged tiles', async () => {
    seedProfile(s => {
      s.workouts = [{ id: 'w1', date: '2026-02-15', entries: [{ id: '0025', sets: [{ done: true, weight: 100, r: 1 }] }] }]
    })
    await render()
    search(container, 'bench press')

    const bench = tileNamed(container, 'barbell bench press')
    expect(bench.textContent).toContain('100 kg')
    expect(bench.textContent).toContain('Chest · Barbell')
    expect(tileNamed(container, 'band bench press').textContent).not.toContain('0 kg')
  })

  it('shows No match when nothing matches the search', async () => {
    await render()
    expect(screen().queryByText('No match')).toBeNull()

    search(container, 'zzzzzz')
    expect(tilesIn(container)).toHaveLength(0)
    expect(screen().getByText('No match')).toBeTruthy()
    expect(screen().queryByRole('button', { name: 'Show more' })).toBeNull()
    expect(screen().queryByRole('button', { name: 'Any equipment' })).toBeNull()
    expect(createTile()).toBeTruthy()
  })

  it('falls back to the raw target and body part when an exercise has no known primary muscle', async () => {
    seedProfile(s => {
      s.customEx = [
        { id: 'c-tgfb', name: 'Fallbacktg lift', tg: 'mysterymuscle', bodyPart: '', eq: 'custom', custom: true },
        { id: 'c-bpfb', name: 'Fallbackbp lift', tg: '', bodyPart: 'mystery part', eq: 'custom', custom: true },
        { id: 'c-prim', name: 'Primarypick lift', tg: 'quads', bodyPart: 'upper legs', eq: 'custom', custom: true },
      ]
    })
    await render()

    expect(tileNamed(container, 'Fallbacktg lift').textContent).toContain('Mysterymuscle · Custom')
    expect(tileNamed(container, 'Fallbackbp lift').textContent).toContain('Mystery part · Custom')
    expect(tileNamed(container, 'Primarypick lift').textContent).toContain('Quads · Custom')
  })

  it('lists a saved custom exercise that names no equipment', async () => {
    seedProfile(s => { s.customEx = [{ id: 'c-no-eq', name: 'Plain Press', bodyPart: 'chest', tg: 'chest', custom: true }] })
    await render()

    search(container, 'Plain Press')
    const text = tileNamed(container, 'Plain Press').textContent
    expect(text).toContain('Chest')
    expect(text).not.toContain('·')
  })
})
