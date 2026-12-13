// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import Library from './Library.jsx'
import { useStore } from '../store/useStore.js'
import { DEF } from '../lib/profile/index.js'
import { useUI } from '../store/useUI.js'
import { fireEvent, within } from '@testing-library/react'
import { EXDB } from '../lib/exercises.js'
import { chipIn, chipNamesIn, search, tileNamed, tilesIn } from '../test/library-queries.js'

const FILTER_CHIP_LABELS = [
  'Traps', 'Shoulders', 'Front delts', 'Side delts', 'Rear delts', 'Chest', 'Upper back',
  'Lats', 'Serratus', 'Biceps', 'Triceps', 'Forearms', 'Abs', 'Obliques', 'Lower back',
  'Glutes', 'Quads', 'Hamstrings', 'Adductors', 'Hip flexors', 'Calves', 'Shins', 'Cardio',
]

let container
let root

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
  if (root) await act(async () => { root.unmount() })
  if (container) container.remove()
  root = null
  container = null
  vi.restoreAllMocks()
})

const screen = () => within(container)
const star = tile => within(tile).getByRole('button', { name: /favorites$/ })
const render = async () => { await act(async () => { root.render(<Library />) }) }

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
    useStore.getState().update(s => { s.favorites = ['0001', '0002'] })
    await render()

    expect(chipNamesIn(container)[0]).toBe('Favorites (2)')
    fireEvent.click(chipIn(container, 'Favorites (2)'))
    expect(chipIn(container, 'Favorites (2)').getAttribute('aria-pressed')).toBe('true')
    expect(tilesIn(container)).toHaveLength(2)

    search(container, 'sit-up')
    expect(tilesIn(container)).toHaveLength(1)

    await act(async () => { useStore.getState().update(s => { s.favorites = [] }) })
    expect(chipNamesIn(container).some(name => name.startsWith('Favorites'))).toBe(false)
  })

  it('gracefully falls back to All when the last favorite is unstarred while on the Favorites filter', async () => {
    useStore.getState().update(s => { s.favorites = ['0001'] })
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
    expect(tilesIn(container)).toHaveLength(40)

    fireEvent.click(screen().getByRole('button', { name: 'Show more' }))
    expect(tilesIn(container)).toHaveLength(80)

    fireEvent.click(screen().getByRole('button', { name: 'Show more' }))
    expect(tilesIn(container)).toHaveLength(120)
  })

  it('shows no Show more when the results exactly fill the page', async () => {
    useStore.getState().update(s => { s.favorites = EXDB.slice(0, 40).map(e => e.id) })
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
    useStore.getState().update(s => { s.favorites = EXDB.slice(0, 45).map(e => e.id) })
    await render()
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
