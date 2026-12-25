// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { ExerciseDetail, HowTo, exerciseDetailSheet } from './exercise-detail.tsx'
import { useStore } from '../store/useStore.ts'
import { seedProfile } from '../test/seed-profile.js'
import { DEF } from '../lib/profile/index.ts'
import { isoOf } from '../lib/dates.ts'
import { useUI } from '../store/useUI.ts'
import { fireEvent, within } from '@testing-library/react'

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

describe('ExerciseDetail sheet favorite starring', () => {
  const sampleEx = {
    id: '0001',
    name: '3/4 sit-up',
    bodyPart: 'waist',
    tg: 'abs',
    eq: 'body weight',
    img: '0001-2gPfomN.jpg',
    gif: '0001-2gPfomN.gif'
  }

  it('renders title header with interactive star button and toggles favorite state', async () => {
    await act(async () => {
      root.render(<ExerciseDetail ex={sampleEx} close={vi.fn()} />)
    })

    const title = within(container).getByRole('heading', { level: 1 })
    expect(title).toBeTruthy()
    expect(title.textContent).toBe('3/4 sit-up')

    const starBtn = within(container).getByRole('button', { name: /^(Save|Unsave) exercise$/ })
    expect(starBtn).toBeTruthy()
    expect(starBtn.getAttribute('aria-label')).toBe('Save exercise')
    expect(useStore.getState().S.favorites).toEqual([])

    fireEvent.click(starBtn)

    expect(useStore.getState().S.favorites).toEqual(['0001'])
    expect(starBtn.getAttribute('aria-label')).toBe('Unsave exercise')

    fireEvent.click(starBtn)

    expect(useStore.getState().S.favorites).toEqual([])
    expect(starBtn.getAttribute('aria-label')).toBe('Save exercise')
  })

  it('initializes filled star if exercise is already favorited', async () => {
    seedProfile(s => {
      s.favorites = ['0001', '0002']
    })

    await act(async () => {
      root.render(<ExerciseDetail ex={sampleEx} close={vi.fn()} />)
    })

    const starBtn = within(container).getByRole('button', { name: /^(Save|Unsave) exercise$/ })
    expect(starBtn).toBeTruthy()
    expect(starBtn.getAttribute('aria-label')).toBe('Unsave exercise')
  })
})

describe('ExerciseDetail strength line', () => {
  const DAY = 24 * 60 * 60 * 1000
  const isoAgo = ageDays => isoOf(new Date(Date.now() - ageDays * DAY))
  const bench = { id: '0025', name: 'Bench press', bodyPart: 'chest', tg: 'pectorals', eq: 'barbell', img: '', gif: '' }
  const cable = { id: '0001', name: '3/4 sit-up', bodyPart: 'waist', tg: 'abs', eq: 'body weight', img: '', gif: '' }

  it('shows the strength level under Best for a graded lift', async () => {
    seedProfile(s => {
      s.sex = 'male'
      s.bodyweight = [{ date: isoAgo(5), weight: 80 }]
      s.workouts = [{ id: 'w1', date: isoAgo(10), start: Date.now() - 10 * DAY, entries: [{ id: '0025', sets: [{ done: true, weight: 80, r: 1 }] }], bw: 80 }]
    })

    await act(async () => {
      root.render(<ExerciseDetail ex={bench} close={vi.fn()} />)
    })

    expect(container.textContent).toContain('Strength Intermediate · Peak Intermediate')
  })

  it('shows no strength line for an ungraded exercise', async () => {
    seedProfile(s => {
      s.sex = 'male'
      s.bodyweight = [{ date: isoAgo(5), weight: 80 }]
    })

    await act(async () => {
      root.render(<ExerciseDetail ex={cable} close={vi.fn()} />)
    })

    expect(within(container).queryByText(/^Strength /)).toBeNull()
  })
})

describe('ExerciseDetail muscles and equipment', () => {
  it('names the main muscle first, then the others, for compound movements', async () => {
    const benchEx = {
      id: '0025',
      name: 'barbell bench press',
      bodyPart: 'chest',
      tg: 'pectorals',
      sm: ['shoulders', 'triceps'],
      eq: 'barbell',
    }

    await act(async () => {
      root.render(<ExerciseDetail ex={benchEx} close={vi.fn()} />)
    })
    expect(within(container).getByText('Chest, barbell')).toBeTruthy()
    expect(within(container).getByText('Works chest, front delts, triceps.')).toBeTruthy()
  })

  it('says Cardio for cardio exercises, and no muscles', async () => {
    const cardioEx = {
      id: '1160',
      name: 'stationary bike walk',
      bodyPart: 'cardio',
      tg: 'cardiovascular system',
      eq: 'leverage machine',
    }

    await act(async () => {
      root.render(<ExerciseDetail ex={cardioEx} close={vi.fn()} />)
    })
    expect(within(container).getByText('Cardio, leverage machine')).toBeTruthy()
    expect(within(container).queryByText(/^Works /)).toBeNull()
  })

  it('names the main muscle first, then the others, for custom exercises', async () => {
    const customEx = {
      id: 'c-101',
      name: 'Hammer Preacher Curl',
      bodyPart: 'upper arms',
      tg: 'biceps',
      sm: ['forearm'],
      eq: 'custom',
      custom: true,
    }

    await act(async () => {
      root.render(<ExerciseDetail ex={customEx} close={vi.fn()} />)
    })
    expect(within(container).getByText('Biceps, custom')).toBeTruthy()
    expect(within(container).getByText('Works biceps, forearms.')).toBeTruthy()
  })

  it('names the main muscle first, then the others, for legacy custom exercises via bodypart fallbacks', async () => {
    const legacyEx = {
      id: 'c-legacy-legs',
      name: 'Old Squat Variation',
      bodyPart: 'upper legs',
      eq: 'custom',
      custom: true,
    }

    await act(async () => {
      root.render(<ExerciseDetail ex={legacyEx} close={vi.fn()} />)
    })
    expect(within(container).getByText('Quads, custom')).toBeTruthy()
    expect(within(container).getByText('Works quads, hamstrings, glutes.')).toBeTruthy()
  })

  it('names only the main muscle for an isolation exercise', async () => {
    const isolationEx = {
      id: 'c-curl',
      name: 'dumbbell bicep curl',
      bodyPart: 'upper arms',
      tg: 'biceps',
      sm: [],
      eq: 'dumbbell',
    }

    await act(async () => {
      root.render(<ExerciseDetail ex={isolationEx} close={vi.fn()} />)
    })
    expect(within(container).getByText('Biceps, dumbbell')).toBeTruthy()
    expect(within(container).getByText('Works biceps.')).toBeTruthy()
  })

  it('says Cardio and equipment for custom cardio exercises', async () => {
    const customCardio = {
      id: 'c-treadmill',
      name: 'Sprint Intervals',
      bodyPart: 'cardio',
      tg: 'cardio',
      sm: [],
      eq: 'custom',
      custom: true,
    }

    await act(async () => {
      root.render(<ExerciseDetail ex={customCardio} close={vi.fn()} />)
    })
    expect(within(container).getByText('Cardio, custom')).toBeTruthy()
    expect(within(container).queryByText(/^Works /)).toBeNull()
  })
})

describe('ExerciseDetail estimated 1RM from the log', () => {
  const bench = { id: '0025', name: 'barbell bench press', bodyPart: 'chest', tg: 'pectorals', eq: 'barbell' }

  const logBench = workouts => seedProfile(s => { s.workouts = workouts })

  it('starts from the best estimated set, shows where it came from, and estimates it', async () => {
    logBench([
      { id: 'w1', date: '2026-02-14', entries: [{ id: '0025', sets: [{ done: true, weight: 100, r: 1 }] }] },
      { id: 'w2', date: '2026-02-15', entries: [{ id: '0025', sets: [{ done: true, weight: 90, r: 8 }, { done: true, weight: 85, r: 6 }] }] },
    ])

    await act(async () => {
      root.render(<ExerciseDetail ex={bench} close={vi.fn()} />)
    })

    expect(within(container).getByRole('heading', { name: 'Estimated 1RM' })).toBeTruthy()
    expect(container.textContent).toContain('From your log:')
    expect(within(container).getAllByText(/114\s*kg/)).toHaveLength(2)
    expect(container.textContent).toMatch(/90\s*kg × 8 on Sun 15 Feb/)
    expect(within(container).getByRole('textbox', { name: 'Weight (kg)' }).value).toBe('90')
    expect(within(container).getByRole('textbox', { name: 'Reps' }).value).toBe('8')
    expect(within(container).queryByText('—')).toBeNull()
    expect(container.textContent).toContain('Worked out from one set with the Epley formula. It is not a tested max.')
    expect(container.textContent).not.toContain('beyond that an estimate is guesswork')
    expect(container.textContent).toMatch(/Best 100\s*kg/)
    expect(container.textContent).toContain('Last on 15 Feb: 90×8, 85×6')
  })

  it('starts empty with no log, and estimates once a weight and reps are in', async () => {
    await act(async () => {
      root.render(<ExerciseDetail ex={bench} close={vi.fn()} />)
    })

    expect(container.textContent).not.toContain('From your log:')
    expect(within(container).queryByText(/Best/)).toBeNull()
    expect(within(container).getByText('Estimate')).toBeTruthy()
    expect(within(container).getByRole('textbox', { name: 'Weight (kg)' }).value).toBe('')
    expect(within(container).getByRole('textbox', { name: 'Reps' }).value).toBe('')
    expect(within(container).getByText('—')).toBeTruthy()

    fireEvent.change(within(container).getByRole('textbox', { name: 'Weight (kg)' }), { target: { value: '20' } })
    fireEvent.change(within(container).getByRole('textbox', { name: 'Reps' }), { target: { value: '5' } })
    expect(within(container).getAllByText(/23\.3\s*kg/)).toHaveLength(1)

    fireEvent.click(within(container).getByRole('button', { name: 'Increase Reps' }))

    expect(within(container).getByRole('textbox', { name: 'Reps' }).value).toBe('6')
    expect(within(container).getAllByText(/24\s*kg/)).toHaveLength(1)
  })

  it('starts at the heaviest logged load when no set earns an estimated 1RM', async () => {
    logBench([
      { id: 'w1', date: '2026-02-14', entries: [{ id: '0025', sets: [{ done: true, weight: 100, r: 15 }] }] },
    ])

    await act(async () => {
      root.render(<ExerciseDetail ex={bench} close={vi.fn()} />)
    })

    expect(container.textContent).not.toContain('From your log:')
    expect(within(container).getByRole('textbox', { name: 'Weight (kg)' }).value).toBe('100')
    expect(within(container).getByRole('textbox', { name: 'Reps' }).value).toBe('5')
  })

  it('shows no estimate beyond the rep cap, and reps stay whole numbers', async () => {
    await act(async () => {
      root.render(<ExerciseDetail ex={bench} close={vi.fn()} />)
    })

    fireEvent.change(within(container).getByRole('textbox', { name: 'Weight (kg)' }), { target: { value: '20' } })
    const reps = within(container).getByRole('textbox', { name: 'Reps' })
    expect(reps.getAttribute('inputmode')).toBe('numeric')

    fireEvent.change(reps, { target: { value: '13' } })

    expect(within(container).getByText('—')).toBeTruthy()
    expect(container.textContent).toContain('Enter a weight and 1–12 reps. Above that, the estimate is a guess.')
    expect(container.textContent).not.toContain('Epley formula')

    fireEvent.change(reps, { target: { value: '2.5' } })

    expect(reps.value).toBe('2')
    expect(within(container).queryByText('—')).toBeNull()
    expect(within(container).getAllByText(/21\.3\s*kg/)).toHaveLength(1)
    expect(container.textContent).toContain('Worked out from one set with the Epley formula. It is not a tested max.')
  })

  it('hides the estimator for a bodyweight exercise with nothing logged', async () => {
    const pullUp = { id: 'bw-pull', name: 'Pull-up', bodyPart: 'back', tg: 'lats', eq: 'body weight' }

    await act(async () => {
      root.render(<ExerciseDetail ex={pullUp} close={vi.fn()} />)
    })

    expect(within(container).queryByRole('heading', { name: 'Estimated 1RM' })).toBeNull()
    expect(within(container).queryByRole('textbox', { name: 'Weight (kg)' })).toBeNull()
  })

  it('shows the estimator for a bodyweight exercise once a set is logged', async () => {
    const pullUp = { id: 'bw-pull', name: 'Pull-up', bodyPart: 'back', tg: 'lats', eq: 'body weight' }
    logBench([
      { id: 'w1', date: '2026-02-15', entries: [{ id: 'bw-pull', sets: [{ done: true, weight: 10, r: 8 }] }] },
    ])

    await act(async () => {
      root.render(<ExerciseDetail ex={pullUp} close={vi.fn()} />)
    })

    expect(within(container).getByRole('heading', { name: 'Estimated 1RM' })).toBeTruthy()
    expect(container.textContent).toContain('From your log:')
    expect(within(container).getByRole('textbox', { name: 'Weight (kg)' }).value).toBe('10')
    expect(within(container).getByRole('textbox', { name: 'Reps' }).value).toBe('8')
  })

  it('shows no estimator for an exercise logged as a hold', async () => {
    const plank = { id: '2135', name: 'weighted front plank', bodyPart: 'waist', tg: 'abs', eq: 'weighted' }
    logBench([{ id: 'w1', date: '2026-02-15', entries: [{ id: '2135', sets: [{ done: true, sec: 60 }] }] }])

    await act(async () => { root.render(<ExerciseDetail ex={plank} close={vi.fn()} />) })

    expect(within(container).queryByRole('heading', { name: 'Estimated 1RM' })).toBeNull()
  })

  it('shows no estimator for a cardio exercise', async () => {
    const bike = { id: '1160', name: 'stationary bike walk', bodyPart: 'cardio', tg: 'cardiovascular system', eq: 'leverage machine' }

    await act(async () => {
      root.render(<ExerciseDetail ex={bike} close={vi.fn()} />)
    })

    expect(within(container).queryByRole('heading', { name: 'Estimated 1RM' })).toBeNull()
    expect(within(container).queryByRole('textbox', { name: 'Weight (kg)' })).toBeNull()
    expect(within(container).queryByRole('textbox', { name: 'Reps' })).toBeNull()
  })
})

describe('How to do an exercise', () => {
  it('shows the description and each step when the exercise has them', async () => {
    const ex = {
      id: '0025',
      name: 'barbell bench press',
      bodyPart: 'chest',
      tg: 'pectorals',
      eq: 'barbell',
      desc: 'Lower the bar to your chest with control.',
      st: ['Brace your core and plant your feet', 'Press the bar evenly to lockout'],
    }

    await act(async () => {
      root.render(<HowTo ex={ex} />)
    })

    expect(within(container).getByText('Lower the bar to your chest with control.')).toBeTruthy()
    expect(within(container).getByRole('heading', { name: 'How to' })).toBeTruthy()
    expect(within(container).getByText('Brace your core and plant your feet')).toBeTruthy()
    expect(within(container).getByText('Press the bar evenly to lockout')).toBeTruthy()
  })

  it('says so when an exercise has no instructions, and its page then offers none', async () => {
    const ex = { id: '0025', name: 'barbell bench press', bodyPart: 'chest', tg: 'pectorals', eq: 'barbell' }

    await act(async () => { root.render(<HowTo ex={ex} />) })
    expect(within(container).getByText('No instructions for this exercise.')).toBeTruthy()

    await act(async () => { root.render(<ExerciseDetail ex={ex} close={vi.fn()} />) })
    expect(within(container).queryByRole('button', { name: 'How to do it' })).toBeNull()
  })

  it('opens from the play key on the exercise page', async () => {
    const ex = { id: '0025', name: 'barbell bench press', bodyPart: 'chest', tg: 'pectorals', eq: 'barbell', st: ['Brace'] }
    await act(async () => { root.render(<ExerciseDetail ex={ex} close={vi.fn()} />) })
    fireEvent.click(within(container).getByRole('button', { name: 'How to do it' }))
    expect(useUI.getState().sheets).toHaveLength(1)
  })
})

describe('ExerciseDetail sheet actions', () => {
  const bench = { id: '0025', name: 'barbell bench press', bodyPart: 'chest', tg: 'pectorals', eq: 'barbell' }
  const custom = { id: 'c-101', name: 'Hammer Preacher Curl', bodyPart: 'upper arms', tg: 'biceps', sm: [], eq: 'custom', custom: true }

  const renderOpenSheet = async () => {
    const sheetHost = document.createElement('div')
    document.body.appendChild(sheetHost)
    const sheetRoot = createRoot(sheetHost)
    await act(async () => {
      sheetRoot.render(useUI.getState().sheets[0].render(() => {}))
    })
    return { sheetHost, sheetRoot }
  }

  const unmountSheet = async ({ sheetHost, sheetRoot }) => {
    await act(async () => { sheetRoot.unmount() })
    sheetHost.remove()
  }

  it('opens the add-to-routine sheet from its button, and a plain exercise has no Edit or Delete', async () => {
    await act(async () => {
      root.render(<ExerciseDetail ex={bench} close={vi.fn()} />)
    })

    expect(within(container).queryByRole('button', { name: 'Edit' })).toBeNull()
    expect(within(container).queryByRole('button', { name: 'Delete' })).toBeNull()

    fireEvent.click(within(container).getByRole('button', { name: 'Add to a routine' }))

    expect(useUI.getState().sheets).toHaveLength(1)
    const sheet = await renderOpenSheet()
    expect(within(sheet.sheetHost).getByRole('heading', { name: 'Add “barbell bench press”' })).toBeTruthy()
    await unmountSheet(sheet)
  })

  it('Edit opens the custom exercise form over this sheet, and saving opens the exercise again', async () => {
    seedProfile(s => { s.customEx = [custom] })
    const close = vi.fn()
    await act(async () => {
      root.render(<ExerciseDetail ex={custom} close={close} />)
    })

    fireEvent.click(within(container).getByRole('button', { name: 'Edit' }))

    expect(close).not.toHaveBeenCalled()
    const sheet = await renderOpenSheet()
    expect(within(sheet.sheetHost).getByRole('heading', { name: 'Edit custom exercise' })).toBeTruthy()
    const before = useUI.getState().sheets.length
    await act(async () => { fireEvent.click(within(sheet.sheetHost).getByRole('button', { name: 'Save' })) })
    expect(close).toHaveBeenCalledTimes(1)
    expect(useUI.getState().sheets.length).toBeGreaterThanOrEqual(before)
    expect(useUI.getState().sheets.at(-1).kind).toBe('full')
    await unmountSheet(sheet)
  })

  it('Delete opens the confirmation naming the exercise', async () => {
    await act(async () => {
      root.render(<ExerciseDetail ex={custom} close={vi.fn()} />)
    })

    fireEvent.click(within(container).getByRole('button', { name: 'Delete' }))

    expect(useUI.getState().sheets).toHaveLength(1)
    expect(useUI.getState().sheets[0].kind).toBe('center')
    const sheet = await renderOpenSheet()
    expect(within(sheet.sheetHost).getByRole('heading', { name: 'Delete “Hammer Preacher Curl”?' })).toBeTruthy()
    await unmountSheet(sheet)
  })

  it('exerciseDetailSheet opens this detail as a sheet', async () => {
    await act(async () => {
      exerciseDetailSheet(bench)
    })

    expect(useUI.getState().sheets).toHaveLength(1)
    const sheet = await renderOpenSheet()
    expect(within(sheet.sheetHost).getByRole('heading', { level: 1, name: 'barbell bench press' })).toBeTruthy()
    await unmountSheet(sheet)
  })
})
