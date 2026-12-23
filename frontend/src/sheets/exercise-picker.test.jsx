// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { ExercisePicker, exercisePicker } from './exercise-picker.tsx'
import { useStore } from '../store/useStore.ts'
import { seedProfile } from '../test/seed-profile.js'
import { DEF } from '../lib/profile/index.ts'
import { useUI } from '../store/useUI.ts'
import { fireEvent, within } from '@testing-library/react'
import { allChips, chipRow, isOn, typeInto, FILTER_CHIP_LABELS } from '../test/catalogue-queries.js'
import { tilesIn, tileNamed } from '../test/library-queries.js'

let container
let root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useStore.getState().replaceState(JSON.parse(JSON.stringify(DEF)))
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })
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

const chipByText = (host, text) => allChips(host).find(b => b.textContent.trim().startsWith(text))

const numberedCustoms = (prefix, count, eqs) => Array.from(
  { length: count },
  (_, i) => ({
    id: `${prefix}-${i + 1}`,
    name: `${prefix} move ${i + 1}`,
    bodyPart: 'chest',
    tg: 'chest',
    eq: eqs[i % eqs.length],
    custom: true,
    sm: [],
  }),
)

const renderOpenSheet = async () => {
  const sheetHost = document.createElement('div')
  document.body.appendChild(sheetHost)
  const sheetRoot = createRoot(sheetHost)
  await act(async () => {
    sheetRoot.render(useUI.getState().sheets[0].render(() => {}))
  })
  return {
    sheetHost,
    cleanup: async () => {
      await act(async () => { sheetRoot.unmount() })
      sheetHost.remove()
    },
  }
}

describe('ExercisePicker favorites integration', () => {
  it('places Favorites chip first (ahead of Chosen and All) when favorites exist', async () => {
    seedProfile(s => {
      s.favorites = ['0001', '0002']
      s.routines = [
        { id: 'r1', name: 'R1', icon: '💪', ex: [{ id: '0003', sets: 3, reps: 10 }] }
      ]
    })

    await act(async () => {
      root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />)
    })

    const chipButtons = allChips(container)
    expect(chipButtons.length).toBeGreaterThan(3)

    expect(chipButtons[0].textContent).toContain('Favorites (2)')

    expect(chipButtons[1].textContent).toContain('Chosen (1)')

    expect(chipButtons[2].textContent).toBe('All')
  })

  it('hides Favorites chip when favorites is empty', async () => {
    seedProfile(s => {
      s.favorites = []
      s.routines = [
        { id: 'r1', name: 'R1', icon: '💪', ex: [{ id: '0003', sets: 3, reps: 10 }] }
      ]
    })

    await act(async () => {
      root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />)
    })

    const chipButtons = allChips(container)
    const chipTexts = chipButtons.map(b => b.textContent)
    expect(chipTexts.some(t => t.includes('Favorites'))).toBe(false)
    expect(chipButtons[0].textContent).toContain('Chosen (1)')
    expect(chipButtons[1].textContent).toBe('All')
  })

  it('renders in-row star buttons on picker rows and toggles favorite without picking exercise', async () => {
    seedProfile(s => {
      s.favorites = ['0001']
    })

    const onPick = vi.fn()
    await act(async () => {
      root.render(<ExercisePicker onPick={onPick} close={vi.fn()} />)
    })

    const exerciseItems = tilesIn(container)
    expect(exerciseItems.length).toBeGreaterThan(2)

    const firstStarBtn = within(exerciseItems[0]).getByRole('button', { name: /favorites$/ })
    expect(firstStarBtn).toBeTruthy()
    expect(firstStarBtn.getAttribute('aria-label')).toBe('Remove from favorites')

    const secondStarBtn = within(exerciseItems[1]).getByRole('button', { name: /favorites$/ })
    expect(secondStarBtn).toBeTruthy()
    expect(secondStarBtn.getAttribute('aria-label')).toBe('Add to favorites')

    fireEvent.click(secondStarBtn)

    expect(useStore.getState().S.favorites).toEqual(['0001', '0002'])
    expect(onPick).not.toHaveBeenCalled()
    expect(secondStarBtn.getAttribute('aria-label')).toBe('Remove from favorites')

    fireEvent.click(firstStarBtn)

    expect(useStore.getState().S.favorites).toEqual(['0002'])
    expect(onPick).not.toHaveBeenCalled()
    expect(firstStarBtn.getAttribute('aria-label')).toBe('Add to favorites')

    fireEvent.click(exerciseItems[0])

    expect(onPick).toHaveBeenCalledTimes(1)
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: '0001', name: '3/4 sit-up' }))
  })

  it('renders an empty state message when favorites filter is active with no matching items', async () => {
    seedProfile(s => {
      s.favorites = ['0001']
    })

    await act(async () => {
      root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />)
    })

    const favChip = allChips(container)
      .find(b => b.textContent.includes('Favorites'))

    fireEvent.click(favChip)

    const starBtn = within(tilesIn(container)[0]).getByRole('button', { name: /favorites$/ })
    expect(starBtn).toBeTruthy()

    fireEvent.click(starBtn)

    const emptyState = within(container).getByText(/No favorites yet/)
    expect(emptyState).toBeTruthy()
    expect(emptyState.textContent).toContain('No favorites yet')
  })

})

describe('ExercisePicker own-first order', () => {
  it('sorts a favorite and a used exercise above "3/4 Sit-Up" when there is no search', async () => {
    seedProfile(s => {
      s.favorites = ['0025']
      s.workouts = [{ id: 'w1', date: '2026-03-01', start: 1, end: 2, entries: [{ id: '0047', sets: [{ weight: 0, r: 10, done: true }] }] }]
    })
    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />) })

    const names = tilesIn(container).map(el => el.getAttribute('aria-label'))
    const sitUp = names.findIndex(n => n.toLowerCase() === '3/4 sit-up')
    expect(sitUp).toBeGreaterThan(-1)
    expect(names.slice(0, 2)).toEqual(['barbell bench press', 'barbell incline bench press'])
    expect(sitUp).toBe(2)
  })
})

describe('ExercisePicker canonical muscle filtering and search', () => {
  it('renders Favorites, Chosen and All, then muscle filter chips with literal labels in a fixed order', async () => {
    seedProfile(s => {
      s.favorites = ['0001']
      s.routines = [{ id: 'r1', name: 'R1', icon: '💪', ex: [{ id: '0025', sets: 3, reps: 10 }] }]
    })

    await act(async () => {
      root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />)
    })

    const chips = chipRow(container, 0).map(c => c.textContent.trim())
    expect(chips.slice(0, 3)).toEqual(['Favorites (1)', 'Chosen (1)', 'All'])
    expect(chips.filter(c => FILTER_CHIP_LABELS.includes(c))).toEqual(FILTER_CHIP_LABELS)
  })

  it('surfaces secondary compound movements with inline secondary badges when a muscle filter is selected', async () => {
    await act(async () => {
      root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />)
    })

    const tricepsChip = allChips(container)
      .find(b => b.textContent.trim() === 'Triceps')
    expect(tricepsChip).toBeTruthy()

    fireEvent.click(tricepsChip)

    const items = tilesIn(container)
    const benchItem = items.find(it => it.textContent.toLowerCase().includes('bench press'))
    expect(benchItem).toBeTruthy()

    expect(within(benchItem).getByText(/Secondary: Triceps/)).toBeTruthy()
  })

  it('searches exercises matching primary and secondary muscle names in picker', async () => {
    await act(async () => {
      root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />)
    })

    const searchInput = within(container).getByRole('textbox', { name: 'Search exercises' })
    typeInto(searchInput, 'triceps')

    const items = tilesIn(container)
    expect(items.length).toBeGreaterThan(5)

    const showMore = within(container).getByRole('button', { name: /Show more/ })
    if (showMore) {
      fireEvent.click(showMore)
    }

    const allItems = tilesIn(container)
    const benchItem = allItems.find(it => it.textContent.toLowerCase().includes('bench press'))
    expect(benchItem).toBeTruthy()
    expect(within(benchItem).getByText(/Secondary: Triceps/)).toBeTruthy()
    expect(benchItem.textContent.toLowerCase()).toContain('chest')
  })

  it('resets the shown count when the search changes', async () => {
    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />) })

    expect(tilesIn(container)).toHaveLength(50)
    fireEvent.click(within(container).getByRole('button', { name: /Show more/ }))
    expect(tilesIn(container)).toHaveLength(100)

    typeInto(within(container).getByRole('textbox', { name: 'Search exercises' }), 'bench')

    expect(tilesIn(container)).toHaveLength(50)
    expect(within(container).getByRole('button', { name: /Show more/ })).toBeTruthy()
  })

  it('Clear empties the search and resets the shown count', async () => {
    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />) })

    const searchInput = within(container).getByRole('textbox', { name: 'Search exercises' })
    typeInto(searchInput, 'bench')
    fireEvent.click(within(container).getByRole('button', { name: /Show more/ }))
    expect(tilesIn(container)).toHaveLength(73)

    fireEvent.click(within(container).getByRole('button', { name: 'Clear' }))

    expect(searchInput.value).toBe('')
    expect(tilesIn(container)).toHaveLength(50)
    expect(within(container).getByRole('button', { name: /Show more/ })).toBeTruthy()
  })

  it('filters exercises by Cardio chip and allows equipment filtering within muscle filter', async () => {
    await act(async () => {
      root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />)
    })

    const cardioChip = allChips(container)
      .find(b => b.textContent.trim() === 'Cardio')
    expect(cardioChip).toBeTruthy()

    fireEvent.click(cardioChip)

    let items = tilesIn(container)
    expect(items.length).toBeGreaterThan(0)
    expect(items.every(it => it.textContent.toLowerCase().includes('cardio'))).toBe(true)

    const chestChip = allChips(container)
      .find(b => b.textContent.trim() === 'Chest')
    expect(chestChip).toBeTruthy()

    fireEvent.click(chestChip)

    const eqChips = chipRow(container, 1)
    const dumbbellChip = eqChips.find(b => b.textContent.toLowerCase().includes('dumbbell'))
    expect(dumbbellChip).toBeTruthy()

    fireEvent.click(dumbbellChip)

    items = tilesIn(container)
    expect(items.length).toBeGreaterThan(0)
    expect(items.every(it => it.textContent.toLowerCase().includes('dumbbell'))).toBe(true)
  })

})

describe('ExercisePicker scope chips', () => {
  it('hides Favorites and Chosen chips while their counts are zero and shows them once exercises qualify', async () => {
    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />) })

    expect(chipByText(container, 'Favorites')).toBeUndefined()
    expect(chipByText(container, 'Chosen')).toBeUndefined()
    expect(isOn(chipByText(container, 'All'))).toBe(true)
    expect(within(container).queryByText(/No match/)).toBeNull()

    await act(async () => {
      seedProfile(s => {
        s.favorites = ['0001']
        s.routines = [{ id: 'r1', name: 'R1', icon: '💪', ex: [{ id: '0003', sets: 3, reps: 10 }] }]
      })
    })

    expect(chipByText(container, 'Favorites (1)')).toBeTruthy()
    expect(isOn(chipByText(container, 'Favorites'))).toBe(false)
    expect(chipByText(container, 'Chosen (1)')).toBeTruthy()
    expect(isOn(chipByText(container, 'Chosen'))).toBe(false)
  })

  it('Favorites chip scopes to favorites and resets equipment and the shown count', async () => {
    const customs = numberedCustoms('favmove', 60, ['dumbbell', 'barbell'])
    seedProfile(s => {
      s.customEx = customs
      s.favorites = customs.map(c => c.id)
    })

    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />) })

    const dumbbellChip = chipByText(container, 'Dumbbell')
    fireEvent.click(dumbbellChip)
    expect(isOn(dumbbellChip)).toBe(true)
    fireEvent.click(within(container).getByRole('button', { name: /Show more/ }))
    expect(tilesIn(container)).toHaveLength(100)

    fireEvent.click(chipByText(container, 'Favorites'))

    expect(isOn(chipByText(container, 'Favorites'))).toBe(true)
    expect(isOn(chipByText(container, 'All'))).toBe(false)
    expect(isOn(chipByText(container, 'Any equipment'))).toBe(true)
    const items = tilesIn(container)
    expect(items).toHaveLength(50)
    expect(items.some(it => it.textContent.includes('Barbell'))).toBe(true)
    expect(items.every(it => it.getAttribute('aria-label').startsWith('favmove move'))).toBe(true)
  })

  it('Chosen chip scopes to chosen exercises, hides Create your own, and resets equipment and the shown count', async () => {
    const customs = numberedCustoms('chosenmove', 60, ['dumbbell', 'barbell'])
    seedProfile(s => {
      s.customEx = customs
      s.favorites = ['0001']
      s.routines = [{
        id: 'r1', name: 'R1', icon: '💪',
        ex: customs.map(c => ({ id: c.id, sets: 3, reps: 10 })),
      }]
    })

    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />) })

    fireEvent.click(chipByText(container, 'Dumbbell'))
    fireEvent.click(within(container).getByRole('button', { name: /Show more/ }))
    expect(tilesIn(container)).toHaveLength(100)

    fireEvent.click(chipByText(container, 'Chosen'))

    expect(isOn(chipByText(container, 'Chosen'))).toBe(true)
    expect(isOn(chipByText(container, 'All'))).toBe(false)
    expect(isOn(chipByText(container, 'Any equipment'))).toBe(true)
    expect(within(container).queryByRole('button', { name: /Create your own exercise/ })).toBeNull()
    const items = tilesIn(container)
    expect(items).toHaveLength(50)
    expect(items.every(it => it.getAttribute('aria-label').startsWith('chosenmove move'))).toBe(true)
    expect(items.some(it => it.getAttribute('aria-label') === '3/4 sit-up')).toBe(false)
    expect(items.some(it => it.textContent.includes('Barbell'))).toBe(true)
  })
})

describe('ExercisePicker muscle, All and equipment chips', () => {
  it('a muscle chip scopes to that muscle and resets equipment and the shown count', async () => {
    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />) })

    expect(isOn(chipByText(container, 'All'))).toBe(true)
    expect(isOn(chipByText(container, 'Chest'))).toBe(false)

    fireEvent.click(chipByText(container, 'Dumbbell'))
    fireEvent.click(within(container).getByRole('button', { name: /Show more/ }))
    expect(tilesIn(container)).toHaveLength(100)

    fireEvent.click(chipByText(container, 'Chest'))

    expect(isOn(chipByText(container, 'Chest'))).toBe(true)
    expect(isOn(chipByText(container, 'All'))).toBe(false)
    expect(isOn(chipByText(container, 'Any equipment'))).toBe(true)
    expect(tilesIn(container)).toHaveLength(50)
    expect(tilesIn(container).some(it => it.getAttribute('aria-label') === 'barbell bench press')).toBe(true)
    expect(tilesIn(container).some(it => it.getAttribute('aria-label') === '3/4 sit-up')).toBe(false)
  })

  it('the All chip clears the muscle and equipment filters and resets the shown count', async () => {
    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />) })

    fireEvent.click(chipByText(container, 'Chest'))
    fireEvent.click(chipByText(container, 'Dumbbell'))
    fireEvent.click(within(container).getByRole('button', { name: /Show more/ }))
    expect(tilesIn(container)).toHaveLength(57)

    fireEvent.click(chipByText(container, 'All'))

    expect(isOn(chipByText(container, 'All'))).toBe(true)
    expect(isOn(chipByText(container, 'Chest'))).toBe(false)
    expect(isOn(chipByText(container, 'Any equipment'))).toBe(true)
    const items = tilesIn(container)
    expect(items).toHaveLength(50)
    expect(items[0].getAttribute('aria-label')).toBe('3/4 sit-up')
  })

  it('hides the equipment row when the matching exercises offer only one equipment', async () => {
    seedProfile(s => { s.favorites = ['0001'] })

    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />) })

    expect(chipByText(container, 'Any equipment')).toBeTruthy()

    fireEvent.click(chipByText(container, 'Favorites'))

    expect(tilesIn(container)).toHaveLength(1)
    expect(chipByText(container, 'Any equipment')).toBeUndefined()
    expect(chipByText(container, 'Body weight')).toBeUndefined()
  })

  it('an equipment chip filters to that equipment and Any equipment clears it and resets the shown count', async () => {
    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />) })

    const dumbbellChip = chipByText(container, 'Dumbbell')
    fireEvent.click(dumbbellChip)
    expect(isOn(dumbbellChip)).toBe(true)
    expect(isOn(chipByText(container, 'Any equipment'))).toBe(false)
    expect(tilesIn(container)).toHaveLength(50)

    fireEvent.click(within(container).getByRole('button', { name: /Show more/ }))
    expect(tilesIn(container)).toHaveLength(100)

    fireEvent.click(chipByText(container, 'Any equipment'))

    expect(isOn(chipByText(container, 'Any equipment'))).toBe(true)
    expect(isOn(chipByText(container, 'Dumbbell'))).toBe(false)
    const items = tilesIn(container)
    expect(items).toHaveLength(50)
    expect(items.some(it => it.getAttribute('aria-label') === '3/4 sit-up')).toBe(true)

    fireEvent.click(within(container).getByRole('button', { name: /Show more/ }))
    expect(tilesIn(container)).toHaveLength(100)

    fireEvent.click(chipByText(container, 'Dumbbell'))
    expect(isOn(chipByText(container, 'Dumbbell'))).toBe(true)
    expect(isOn(chipByText(container, 'Any equipment'))).toBe(false)
    expect(tilesIn(container)).toHaveLength(50)
  })
})

describe('ExercisePicker create your own exercise', () => {
  it('clicking Create your own opens a form prefilled with the trimmed search and picking the created exercise calls onPick', async () => {
    const onPick = vi.fn()
    await act(async () => { root.render(<ExercisePicker onPick={onPick} close={vi.fn()} />) })

    typeInto(within(container).getByRole('textbox', { name: 'Search exercises' }), '  bench press special  ')
    fireEvent.click(within(container).getByRole('button', { name: /Create your own exercise/ }))

    expect(useUI.getState().sheets).toHaveLength(1)
    const sheet = await renderOpenSheet()
    try {
      expect(within(sheet.sheetHost).getByRole('heading', { level: 3, name: 'Create your own exercise' })).toBeTruthy()
      expect(within(sheet.sheetHost).getByRole('textbox', { name: 'Exercise name' }).value).toBe('bench press special')

      fireEvent.click(within(sheet.sheetHost).getByRole('button', { name: 'Chest' }))
      fireEvent.click(within(sheet.sheetHost).getByRole('button', { name: 'Create exercise' }))

      expect(onPick).toHaveBeenCalledTimes(1)
      expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ name: 'bench press special', tg: 'chest' }))
      expect(useStore.getState().S.customEx).toHaveLength(1)
    } finally {
      await sheet.cleanup()
    }
  })

  it('Enter and Space on Create your own open the form and another key does not', async () => {
    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />) })

    const createItem = within(container).getByRole('button', { name: /Create your own exercise/ })

    fireEvent.keyDown(createItem, { key: 'Enter' })
    expect(useUI.getState().sheets).toHaveLength(1)

    useUI.setState({ sheets: [] })
    fireEvent.keyDown(createItem, { key: ' ' })
    expect(useUI.getState().sheets).toHaveLength(1)

    useUI.setState({ sheets: [] })
    fireEvent.keyDown(createItem, { key: 'a' })
    expect(useUI.getState().sheets).toHaveLength(0)
  })

  it('Enter on Create your own opens a form prefilled with the trimmed search and creating there calls onPick', async () => {
    const onPick = vi.fn()
    await act(async () => { root.render(<ExercisePicker onPick={onPick} close={vi.fn()} />) })

    typeInto(within(container).getByRole('textbox', { name: 'Search exercises' }), '  keyboard move  ')
    fireEvent.keyDown(within(container).getByRole('button', { name: /Create your own exercise/ }), { key: 'Enter' })

    expect(useUI.getState().sheets).toHaveLength(1)
    const sheet = await renderOpenSheet()
    try {
      expect(within(sheet.sheetHost).getByRole('textbox', { name: 'Exercise name' }).value).toBe('keyboard move')

      fireEvent.click(within(sheet.sheetHost).getByRole('button', { name: 'Chest' }))
      fireEvent.click(within(sheet.sheetHost).getByRole('button', { name: 'Create exercise' }))

      expect(onPick).toHaveBeenCalledTimes(1)
      expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ name: 'keyboard move', tg: 'chest' }))
    } finally {
      await sheet.cleanup()
    }
  })

  it('Enter on Create your own prevents the default action', async () => {
    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />) })

    const createItem = within(container).getByRole('button', { name: /Create your own exercise/ })
    const enter = new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    await act(async () => { createItem.dispatchEvent(enter) })

    expect(enter.defaultPrevented).toBe(true)
    expect(useUI.getState().sheets).toHaveLength(1)
  })
})

describe('ExercisePicker rows', () => {
  it('labels a row by its primary muscle name, falling back to tg then bodyPart', async () => {
    seedProfile(s => {
      s.customEx = [
        { id: 'c-fb1', name: 'Weird Ankle Move', bodyPart: 'mystery part', tg: 'ankles', eq: 'custom', custom: true, sm: [] },
        { id: 'c-fb2', name: 'Mystery Gait Swing', bodyPart: 'mystery part', eq: 'custom', custom: true, sm: [] },
        { id: 'c-fb3', name: 'Delts Raise Special', bodyPart: 'shoulders', tg: 'delts', eq: 'custom', custom: true, sm: [] },
        { id: 'c-fb4', name: 'Pec Fly Special', bodyPart: 'shoulders', tg: 'pectorals', eq: 'custom', custom: true, sm: [] },
      ]
    })

    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />) })

    expect(tileNamed(container, 'Delts Raise Special').textContent).toContain('Front delts · Custom')
    expect(tileNamed(container, 'Pec Fly Special').textContent).toContain('Chest · Custom')
    expect(tileNamed(container, 'Weird Ankle Move').textContent).toContain('Ankles · Custom')
    expect(tileNamed(container, 'Mystery Gait Swing').textContent).toContain('Mystery part · Custom')
  })

  it('lists a saved custom exercise that names no equipment, and picks it', async () => {
    const onPick = vi.fn()
    const noEquipment = { id: 'c-no-eq', name: 'Plain Chest Move', bodyPart: 'chest', tg: 'chest', custom: true }
    seedProfile(s => { s.customEx = [noEquipment] })

    await act(async () => { root.render(<ExercisePicker onPick={onPick} />) })
    const row = within(container).getByRole('button', { name: 'Plain Chest Move' })

    expect(within(row).getByText('Chest')).toBeTruthy()
    fireEvent.click(row)
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 'c-no-eq' }))
  })

  it('Enter and Space on a row pick it, another key does not, and Enter on its star button does not pick it', async () => {
    const onPick = vi.fn()
    await act(async () => { root.render(<ExercisePicker onPick={onPick} close={vi.fn()} />) })

    typeInto(within(container).getByRole('textbox', { name: 'Search exercises' }), 'barbell bench press')
    const tile = tileNamed(container, 'barbell bench press')
    expect(tile).toBeTruthy()

    fireEvent.keyDown(tile, { key: 'Enter' })
    expect(onPick).toHaveBeenCalledTimes(1)
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: '0025' }))

    onPick.mockClear()
    fireEvent.keyDown(tile, { key: ' ' })
    expect(onPick).toHaveBeenCalledTimes(1)

    onPick.mockClear()
    fireEvent.keyDown(tile, { key: 'a' })
    expect(onPick).not.toHaveBeenCalled()

    const starBtn = within(tile).getByRole('button', { name: /favorites$/ })
    fireEvent.keyDown(starBtn, { key: 'Enter' })
    expect(onPick).not.toHaveBeenCalled()
  })

  it('Enter on a row prevents the default action', async () => {
    const onPick = vi.fn()
    await act(async () => { root.render(<ExercisePicker onPick={onPick} close={vi.fn()} />) })

    typeInto(within(container).getByRole('textbox', { name: 'Search exercises' }), 'barbell bench press')
    const tile = tileNamed(container, 'barbell bench press')

    const enter = new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    await act(async () => { tile.dispatchEvent(enter) })
    expect(enter.defaultPrevented).toBe(true)
    expect(onPick).toHaveBeenCalledTimes(1)

    onPick.mockClear()
    const letter = new window.KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true })
    await act(async () => { tile.dispatchEvent(letter) })
    expect(letter.defaultPrevented).toBe(false)
    expect(onPick).not.toHaveBeenCalled()
  })
})

describe('ExercisePicker empty states and paging boundary', () => {
  it('removing the last favorite in the sheet shows the favorites empty state and keeps the pressed chip', async () => {
    seedProfile(s => { s.favorites = ['0001'] })

    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />) })

    fireEvent.click(chipByText(container, 'Favorites'))
    fireEvent.click(within(tilesIn(container)[0]).getByRole('button', { name: /favorites$/ }))

    expect(within(container).getByText(/No favorites yet/)).toBeTruthy()
    expect(within(container).queryByText(/No match/)).toBeNull()
    expect(within(container).queryByText(/Nothing chosen yet/)).toBeNull()
    const favChip = chipByText(container, 'Favorites (0)')
    expect(favChip).toBeTruthy()
    expect(isOn(favChip)).toBe(true)
  })

  it('a search with no matches shows No match in All, Favorites and Chosen, never the zero-count messages', async () => {
    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />) })

    const searchInput = within(container).getByRole('textbox', { name: 'Search exercises' })
    typeInto(searchInput, 'zzzzqqqq')

    expect(within(container).getByText(/No match/)).toBeTruthy()
    expect(within(container).queryByText(/No favorites yet/)).toBeNull()
    expect(within(container).queryByText(/Nothing chosen yet/)).toBeNull()

    typeInto(searchInput, '')
    await act(async () => {
      seedProfile(s => {
        s.favorites = ['0001']
        s.routines = [{ id: 'r1', name: 'R1', icon: '💪', ex: [{ id: '0003', sets: 3, reps: 10 }] }]
      })
    })
    fireEvent.click(chipByText(container, 'Favorites'))
    typeInto(searchInput, 'zzzzqqqq')

    expect(within(container).getByText(/No match/)).toBeTruthy()
    expect(within(container).queryByText(/No favorites yet/)).toBeNull()

    fireEvent.click(chipByText(container, 'All'))
    fireEvent.click(chipByText(container, 'Chosen'))

    expect(within(container).getByText(/No match/)).toBeTruthy()
    expect(within(container).queryByText(/Nothing chosen yet/)).toBeNull()
  })

  it('shows no Show more when exactly fifty exercises match', async () => {
    const customs = numberedCustoms('exactmove', 50, ['custom'])
    seedProfile(s => {
      s.customEx = customs
      s.favorites = customs.map(c => c.id)
    })

    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />) })

    expect(within(container).getByRole('button', { name: /Show more/ })).toBeTruthy()

    fireEvent.click(chipByText(container, 'Favorites'))

    expect(tilesIn(container)).toHaveLength(50)
    expect(within(container).queryByRole('button', { name: /Show more/ })).toBeNull()
  })

  it('exercisePicker opens the picker as a sheet and picking a row there calls onPick', async () => {
    const onPick = vi.fn()
    await act(async () => { exercisePicker(onPick) })

    expect(useUI.getState().sheets).toHaveLength(1)
    const sheet = await renderOpenSheet()
    try {
      expect(within(sheet.sheetHost).getByRole('heading', { level: 3, name: 'Add exercise' })).toBeTruthy()
      const first = tilesIn(sheet.sheetHost)[0]
      expect(first.getAttribute('aria-label')).toBe('3/4 sit-up')
      fireEvent.click(first)
      expect(onPick).toHaveBeenCalledTimes(1)
      expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ name: '3/4 sit-up' }))
    } finally {
      await sheet.cleanup()
    }
  })
})
