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
import { pickKey, tilesIn, tileNamed } from '../test/library-queries.js'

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

    expect(chipButtons[0].textContent).toContain('Saved (2)')

    expect(chipButtons[1].textContent).toContain('Used (1)')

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
    expect(chipTexts.some(t => t.includes('Saved'))).toBe(false)
    expect(chipButtons[0].textContent).toContain('Used (1)')
    expect(chipButtons[1].textContent).toBe('All')
  })

  it('renders in-row star buttons on picker rows and toggles favorite without picking exercise', async () => {
    seedProfile(s => {
      s.favorites = ['0289']
    })

    const onPick = vi.fn()
    await act(async () => {
      root.render(<ExercisePicker onPick={onPick} close={vi.fn()} />)
    })

    const exerciseItems = tilesIn(container)
    expect(exerciseItems.length).toBeGreaterThan(2)

    const firstStarBtn = within(exerciseItems[0]).getByRole('button', { name: /^(Save|Unsave) exercise$/ })
    expect(firstStarBtn).toBeTruthy()
    expect(firstStarBtn.getAttribute('aria-label')).toBe('Unsave exercise')

    const secondStarBtn = within(exerciseItems[1]).getByRole('button', { name: /^(Save|Unsave) exercise$/ })
    expect(secondStarBtn).toBeTruthy()
    expect(secondStarBtn.getAttribute('aria-label')).toBe('Save exercise')

    fireEvent.click(secondStarBtn)

    expect(useStore.getState().S.favorites).toEqual(['0289', '0025'])
    expect(onPick).not.toHaveBeenCalled()
    expect(secondStarBtn.getAttribute('aria-label')).toBe('Unsave exercise')

    fireEvent.click(firstStarBtn)

    expect(useStore.getState().S.favorites).toEqual(['0025'])
    expect(onPick).not.toHaveBeenCalled()
    expect(firstStarBtn.getAttribute('aria-label')).toBe('Save exercise')

    fireEvent.click(pickKey(exerciseItems[0]))

    expect(onPick).toHaveBeenCalledTimes(1)
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: '0289', name: 'dumbbell bench press' }))
  })

  it('renders an empty state message when favorites filter is active with no matching items', async () => {
    seedProfile(s => {
      s.favorites = ['0001']
    })

    await act(async () => {
      root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />)
    })

    const favChip = allChips(container)
      .find(b => b.textContent.includes('Saved'))

    fireEvent.click(favChip)

    const starBtn = within(tilesIn(container)[0]).getByRole('button', { name: /^(Save|Unsave) exercise$/ })
    expect(starBtn).toBeTruthy()

    fireEvent.click(starBtn)

    const emptyState = within(container).getByText(/Tap the star on an exercise/)
    expect(emptyState).toBeTruthy()
    expect(emptyState.textContent).toContain('Tap the star on an exercise')
  })

})

describe('ExercisePicker own-first order', () => {
  it('sorts a favorite and a used exercise above a common lift when there is no search', async () => {
    seedProfile(s => {
      s.favorites = ['0025']
      s.workouts = [{ id: 'w1', date: '2026-03-01', start: 1, end: 2, entries: [{ id: '0047', sets: [{ weight: 0, r: 10, done: true }] }] }]
    })
    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />) })

    const names = tilesIn(container).map(el => pickKey(el).getAttribute('aria-label'))
    expect(names.slice(0, 3)).toEqual(['barbell bench press', 'barbell incline bench press', 'dumbbell bench press'])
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
    expect(chips.slice(0, 3)).toEqual(['Saved (1)', 'Used (1)', 'All'])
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
    const more = () => within(container).queryByRole('button', { name: /Show more/ })
    while (more()) fireEvent.click(more())

    const items = tilesIn(container)
    const benchItem = items.find(it => pickKey(it).getAttribute('aria-label') === 'barbell bench press')
    expect(benchItem).toBeTruthy()

    expect(within(benchItem).getByText(/also triceps/)).toBeTruthy()
  })

  it('searches exercises matching primary and secondary muscle names in picker', async () => {
    await act(async () => {
      root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />)
    })

    const searchInput = within(container).getByRole('textbox', { name: 'Search exercises' })
    typeInto(searchInput, 'triceps')

    const items = tilesIn(container)
    expect(items.length).toBeGreaterThan(5)

    const more = () => within(container).queryByRole('button', { name: /Show more/ })
    while (more()) fireEvent.click(more())

    const allItems = tilesIn(container)
    const benchItem = allItems.find(it => pickKey(it).getAttribute('aria-label') === 'barbell bench press')
    expect(benchItem).toBeTruthy()
    expect(within(benchItem).getByText(/also triceps/)).toBeTruthy()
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

    expect(chipByText(container, 'Saved')).toBeUndefined()
    expect(chipByText(container, 'Used')).toBeUndefined()
    expect(isOn(chipByText(container, 'All'))).toBe(true)
    expect(within(container).queryByText(/No match/)).toBeNull()

    await act(async () => {
      seedProfile(s => {
        s.favorites = ['0001']
        s.routines = [{ id: 'r1', name: 'R1', icon: '💪', ex: [{ id: '0003', sets: 3, reps: 10 }] }]
      })
    })

    expect(chipByText(container, 'Saved (1)')).toBeTruthy()
    expect(isOn(chipByText(container, 'Saved'))).toBe(false)
    expect(chipByText(container, 'Used (1)')).toBeTruthy()
    expect(isOn(chipByText(container, 'Used'))).toBe(false)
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

    fireEvent.click(chipByText(container, 'Saved'))

    expect(isOn(chipByText(container, 'Saved'))).toBe(true)
    expect(isOn(chipByText(container, 'All'))).toBe(false)
    expect(isOn(chipByText(container, 'Any equipment'))).toBe(true)
    const items = tilesIn(container)
    expect(items).toHaveLength(50)
    expect(items.some(it => it.textContent.includes('barbell'))).toBe(true)
    expect(items.every(it => pickKey(it).getAttribute('aria-label').startsWith('favmove move'))).toBe(true)
  })

  it('Used chip scopes to used exercises, hides Create your own, and resets equipment and the shown count', async () => {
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

    fireEvent.click(chipByText(container, 'Used'))

    expect(isOn(chipByText(container, 'Used'))).toBe(true)
    expect(isOn(chipByText(container, 'All'))).toBe(false)
    expect(isOn(chipByText(container, 'Any equipment'))).toBe(true)
    expect(within(container).queryByRole('button', { name: /Create your own exercise/ })).toBeNull()
    const items = tilesIn(container)
    expect(items).toHaveLength(50)
    expect(items.every(it => pickKey(it).getAttribute('aria-label').startsWith('chosenmove move'))).toBe(true)
    expect(items.some(it => pickKey(it).getAttribute('aria-label') === '3/4 sit-up')).toBe(false)
    expect(items.some(it => it.textContent.includes('barbell'))).toBe(true)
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
    expect(tilesIn(container).some(it => pickKey(it).getAttribute('aria-label') === 'barbell bench press')).toBe(true)
    expect(tilesIn(container).some(it => pickKey(it).getAttribute('aria-label') === '3/4 sit-up')).toBe(false)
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
    expect(pickKey(items[0]).getAttribute('aria-label')).toBe('barbell bench press')
  })

  it('hides the equipment row when the matching exercises offer only one equipment', async () => {
    seedProfile(s => { s.favorites = ['0001'] })

    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />) })

    expect(chipByText(container, 'Any equipment')).toBeTruthy()

    fireEvent.click(chipByText(container, 'Saved'))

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
    expect(items.some(it => pickKey(it).getAttribute('aria-label') === 'barbell bench press')).toBe(true)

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

    expect(tileNamed(container, 'Delts Raise Special').textContent).toContain('Front delts, custom')
    expect(tileNamed(container, 'Pec Fly Special').textContent).toContain('Chest, custom')
    expect(tileNamed(container, 'Weird Ankle Move').textContent).toContain('Ankles, custom')
    expect(tileNamed(container, 'Mystery Gait Swing').textContent).toContain('Mystery part, custom')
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

})

describe('ExercisePicker keyboard use', () => {
  it('offers Create your own, each exercise and its star as native buttons, so Enter and Space work on each', async () => {
    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} />) })
    const row = tilesIn(container)[0]
    const keys = [within(container).getByRole('button', { name: 'Create your own exercise' }), ...within(row).getAllByRole('button')]
    expect(keys.map(key => key.tagName)).toEqual(['BUTTON', 'BUTTON', 'BUTTON'])
  })

  it('saving an exercise from its star does not pick it', async () => {
    const onPick = vi.fn()
    await act(async () => { root.render(<ExercisePicker onPick={onPick} />) })
    fireEvent.click(within(tilesIn(container)[0]).getByRole('button', { name: 'Save exercise' }))
    expect(onPick).not.toHaveBeenCalled()
    expect(useStore.getState().S.favorites).toHaveLength(1)
  })
})

describe('ExercisePicker empty states and paging boundary', () => {
  it('removing the last favorite in the sheet shows the favorites empty state and keeps the pressed chip', async () => {
    seedProfile(s => { s.favorites = ['0001'] })

    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />) })

    fireEvent.click(chipByText(container, 'Saved'))
    fireEvent.click(within(tilesIn(container)[0]).getByRole('button', { name: /^(Save|Unsave) exercise$/ }))

    expect(within(container).getByText(/Tap the star on an exercise/)).toBeTruthy()
    expect(within(container).queryByText(/No match/)).toBeNull()
    expect(within(container).queryByText(/Nothing used yet/)).toBeNull()
    const favChip = chipByText(container, 'Saved (0)')
    expect(favChip).toBeTruthy()
    expect(isOn(favChip)).toBe(true)
  })

  it('says nothing is used yet when the last used exercise leaves its routine', async () => {
    seedProfile(s => { s.routines = [{ id: 'r1', name: 'R1', icon: '💪', ex: [{ id: '0003', sets: 3, reps: 10 }] }] })
    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} />) })
    fireEvent.click(chipByText(container, 'Used'))
    expect(within(container).queryByText(/Nothing used yet/)).toBeNull()

    await act(async () => { seedProfile(s => { s.routines = [] }) })

    expect(within(container).getByText(/Nothing used yet/)).toBeTruthy()
  })

  it('a search with no matches shows No match in All, Favorites and Used, never the zero-count messages', async () => {
    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />) })

    const searchInput = within(container).getByRole('textbox', { name: 'Search exercises' })
    typeInto(searchInput, 'zzzzqqqq')

    expect(within(container).getByRole('group', { name: 'Equipment' })).toBeTruthy()
    expect(within(container).getByText(/No match/)).toBeTruthy()
    expect(within(container).queryByText(/Tap the star on an exercise/)).toBeNull()
    expect(within(container).queryByText(/Nothing used yet/)).toBeNull()

    typeInto(searchInput, '')
    await act(async () => {
      seedProfile(s => {
        s.favorites = ['0001']
        s.routines = [{ id: 'r1', name: 'R1', icon: '💪', ex: [{ id: '0003', sets: 3, reps: 10 }] }]
      })
    })
    fireEvent.click(chipByText(container, 'Saved'))
    typeInto(searchInput, 'zzzzqqqq')

    expect(within(container).getByText(/No match/)).toBeTruthy()
    expect(within(container).queryByText(/Tap the star on an exercise/)).toBeNull()

    fireEvent.click(chipByText(container, 'All'))
    fireEvent.click(chipByText(container, 'Used'))

    expect(within(container).getByText(/No match/)).toBeTruthy()
    expect(within(container).queryByText(/Nothing used yet/)).toBeNull()
  })

  it('shows no Show more when exactly fifty exercises match', async () => {
    const customs = numberedCustoms('exactmove', 50, ['custom'])
    seedProfile(s => {
      s.customEx = customs
      s.favorites = customs.map(c => c.id)
    })

    await act(async () => { root.render(<ExercisePicker onPick={vi.fn()} close={vi.fn()} />) })

    expect(within(container).getByRole('button', { name: /Show more/ })).toBeTruthy()

    fireEvent.click(chipByText(container, 'Saved'))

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
      expect(pickKey(first).getAttribute('aria-label')).toBe('barbell bench press')
      fireEvent.click(pickKey(first))
      expect(onPick).toHaveBeenCalledTimes(1)
      expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ name: 'barbell bench press' }))
    } finally {
      await sheet.cleanup()
    }
  })
})
