// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../platform/sound.ts', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))

const load = async () => (await import('./useUI.ts')).useUI
const sound = async () => await import('../platform/sound.ts')

function setHidden(hidden) {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden })
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: hidden ? 'hidden' : 'visible' })
}

beforeEach(async () => {
  vi.useFakeTimers()
  const useUI = await load()
  useUI.getState().stopRest()
  useUI.getState().stopWork()
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })
  setHidden(false)
})

afterEach(async () => {
  const useUI = await load()
  useUI.getState().stopRest()
  useUI.getState().stopWork()
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })
  setHidden(false)
  vi.clearAllMocks()
  vi.useRealTimers()
})

describe('useUI rest timer', () => {
  it('ticks down to zero without throwing and announces the end of rest', async () => {
    const { useUI } = await import('./useUI.ts')
    const ui = useUI.getState()
    ui.startRest(1, () => true)
    expect(() => vi.advanceTimersByTime(1100)).not.toThrow()
    expect(useUI.getState().timer).toBeNull()
  })

  it('warns at three seconds left with the live sound setting, then completes', async () => {
    const { useUI } = await import('./useUI.ts')
    const { playTimerComplete, playTimerWarning } = await sound()

    useUI.getState().startRest(5, () => false)
    vi.advanceTimersByTime(1000)
    expect(useUI.getState().timer.left).toBe(4)
    expect(playTimerWarning).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1000)
    expect(useUI.getState().timer.left).toBe(3)
    expect(playTimerWarning).toHaveBeenCalledWith(false)

    vi.advanceTimersByTime(3000)
    expect(playTimerComplete).toHaveBeenCalledWith(false)
    expect(useUI.getState().timer).toBeNull()
  })

  it('remembers when a rest ran out, until the next rest, hold or logged set', async () => {
    const useUI = await load()
    const runOut = () => {
      useUI.getState().startRest(5, () => false)
      const endsAt = Date.now() + 5000
      vi.advanceTimersByTime(5000)
      expect(useUI.getState().restOver).toBe(endsAt)
    }
    runOut()
    useUI.getState().startRest(5, () => false)
    expect(useUI.getState().restOver).toBeNull()
    runOut()
    useUI.getState().startWork(5, 'Plank', () => {}, () => false)
    expect(useUI.getState().restOver).toBeNull()
    useUI.getState().stopWork()
    runOut()
    useUI.getState().clearRestOver()
    expect(useUI.getState().restOver).toBeNull()
  })

  it('does not call a rest over when the lifter ended it', async () => {
    const useUI = await load()
    useUI.getState().startRest(30, () => false)
    useUI.getState().stopRest()
    expect(useUI.getState().restOver).toBeNull()
    useUI.getState().startRest(10, () => false)
    useUI.getState().addRest(-15)
    expect(useUI.getState().restOver).toBeNull()
  })

  it('says a rest is over in a message only when a sheet covers the page', async () => {
    const useUI = await load()
    useUI.getState().startRest(2, () => false)
    vi.advanceTimersByTime(2000)
    expect(useUI.getState().toastMsg).toBe('')

    useUI.getState().openSheet(() => null)
    useUI.getState().startRest(2, () => false)
    vi.advanceTimersByTime(2000)
    expect(useUI.getState().toastMsg).toBe('Time for your next set')
  })

  it('ignores a visibility tick within the same second', async () => {
    const { useUI } = await import('./useUI.ts')
    useUI.getState().startRest(10, () => true)
    const before = useUI.getState().timer

    document.dispatchEvent(new Event('visibilitychange'))

    expect(useUI.getState().timer).toBe(before)
  })

  it('ticks on visibility change even between interval beats', async () => {
    const useUI = await load()
    useUI.getState().startRest(10, () => true)
    vi.setSystemTime(Date.now() + 3000)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(useUI.getState().timer.left).toBe(7)
  })

  it('finishes work timer early with vibration and elapsed time', async () => {
    const { useUI } = await import('./useUI.ts')
    const ui = useUI.getState()
    const onDone = vi.fn()

    ui.startWork(45, 'Plank', onDone, () => true)
    expect(useUI.getState().work).toEqual(expect.objectContaining({ left: 45, total: 45, label: 'Plank' }))

    vi.advanceTimersByTime(10000)
    expect(useUI.getState().work?.left).toBe(35)

    ui.finishWorkEarly()

    const { vibrate } = await sound()
    expect(vibrate).toHaveBeenCalledWith(30)
    expect(onDone).toHaveBeenCalledWith(10)
    expect(useUI.getState().work).toBeNull()
  })

  it('refuses a timer without a live sound setting, so mute cannot be ignored', async () => {
    const { useUI } = await import('./useUI.ts')
    expect(() => useUI.getState().startRest(60, undefined)).toThrow(/soundOn/)
    expect(() => useUI.getState().startWork(30, 'Plank', () => {}, undefined)).toThrow(/soundOn/)
    expect(useUI.getState().timer).toBeNull()
  })
})

describe('useUI sheets and toast', () => {
  it('stacks sheets, locks only the locked one, and closes by id, handle or all', async () => {
    const useUI = await load()
    const renderA = () => null
    const renderB = () => null
    const a = useUI.getState().openSheet(renderA)
    const b = useUI.getState().openSheet(renderB, { kind: 'center', locked: true, label: 'Confirm' })

    expect(useUI.getState().sheets.map(s => [s.id, s.kind, s.locked, s.label])).toEqual([
      [a.id, 'sheet', false, undefined],
      [b.id, 'center', true, 'Confirm'],
    ])
    expect(useUI.getState().sheets[0].render).toBe(renderA)

    a.lock(true)
    expect(useUI.getState().sheets.map(s => s.locked)).toEqual([true, true])
    b.lock(false)
    expect(useUI.getState().sheets.map(s => s.locked)).toEqual([true, false])

    a.close()
    expect(useUI.getState().sheets.map(s => s.id)).toEqual([b.id])

    const c = useUI.getState().openSheet(renderA)
    useUI.getState().closeSheet(b.id)
    expect(useUI.getState().sheets.map(s => s.id)).toEqual([c.id])

    useUI.getState().closeAll()
    expect(useUI.getState().sheets).toEqual([])
  })

  it('starts with no sheets, no toast and no timers', async () => {
    vi.resetModules()
    const fresh = (await import('./useUI.ts')).useUI
    expect(fresh.getState().sheets).toEqual([])
    expect(fresh.getState().toastMsg).toBe('')
    expect(fresh.getState().timer).toBeNull()
    expect(fresh.getState().work).toBeNull()
  })

  it('shows a toast and clears it after 2.2 seconds, restarting the clock on a new toast', async () => {
    const useUI = await load()
    useUI.getState().toast('First')
    vi.advanceTimersByTime(2199)
    expect(useUI.getState().toastMsg).toBe('First')
    vi.advanceTimersByTime(1)
    expect(useUI.getState().toastMsg).toBe('')

    useUI.getState().toast('Second')
    vi.advanceTimersByTime(2000)
    useUI.getState().toast('Third')
    vi.advanceTimersByTime(200)
    expect(useUI.getState().toastMsg).toBe('Third')
    vi.advanceTimersByTime(2000)
    expect(useUI.getState().toastMsg).toBe('')
  })
})

describe('useUI rest extension and stopping', () => {
  it('extends the running rest by the added seconds', async () => {
    const useUI = await load()
    useUI.getState().startRest(10, () => true)
    vi.advanceTimersByTime(1000)
    expect(useUI.getState().timer).toEqual(expect.objectContaining({ left: 9, total: 10 }))

    useUI.getState().addRest(5)
    expect(useUI.getState().timer).toEqual(expect.objectContaining({ left: 14, total: 15 }))

    vi.advanceTimersByTime(1000)
    expect(useUI.getState().timer.left).toBe(13)
  })

  it('ends the rest when extension brings it to zero, and ignores extension with no rest', async () => {
    const useUI = await load()
    useUI.getState().addRest(5)
    expect(useUI.getState().timer).toBeNull()

    useUI.getState().startRest(10, () => true)
    useUI.getState().addRest(-10)
    expect(useUI.getState().timer).toBeNull()
    vi.advanceTimersByTime(2000)
    expect(useUI.getState().timer).toBeNull()
  })

  it('stopping rest leaves no ticking timer behind', async () => {
    const useUI = await load()
    const { playTimerComplete } = await sound()
    useUI.getState().startRest(2, () => true)
    useUI.getState().stopRest()
    vi.advanceTimersByTime(5000)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(useUI.getState().timer).toBeNull()
    expect(playTimerComplete).not.toHaveBeenCalled()
  })
})

describe('useUI work timer', () => {
  it('warns near the end and calls onDone with the total when it completes', async () => {
    const useUI = await load()
    const { playTimerComplete, playTimerWarning } = await sound()
    const onDone = vi.fn()

    useUI.getState().startWork(3, 'Hold', onDone, () => false)
    vi.advanceTimersByTime(1000)
    expect(useUI.getState().work.left).toBe(2)
    expect(playTimerWarning).toHaveBeenCalledWith(false)

    vi.advanceTimersByTime(2000)
    expect(playTimerComplete).toHaveBeenCalledWith(false)
    expect(onDone).toHaveBeenCalledWith(3)
    expect(useUI.getState().work).toBeNull()
  })

  it('warns when the hold reaches three seconds left', async () => {
    const useUI = await load()
    const { playTimerWarning } = await sound()
    useUI.getState().startWork(4, 'Hold', () => {}, () => true)
    vi.advanceTimersByTime(1000)
    expect(useUI.getState().work.left).toBe(3)
    expect(playTimerWarning).toHaveBeenCalledWith(true)
  })

  it('ticks the hold on visibility change and ignores a same-second tick', async () => {
    const useUI = await load()
    useUI.getState().startWork(10, 'Hold', () => {}, () => true)
    const before = useUI.getState().work
    document.dispatchEvent(new Event('visibilitychange'))
    expect(useUI.getState().work).toBe(before)

    vi.setSystemTime(Date.now() + 2000)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(useUI.getState().work.left).toBe(8)
  })

  it('completing a hold with no onDone callback just stops it', async () => {
    const useUI = await load()
    useUI.getState().startWork(1, 'Hold', undefined, () => true)
    expect(() => vi.advanceTimersByTime(1000)).not.toThrow()
    expect(useUI.getState().work).toBeNull()
  })

  it('rounds the hold length and never starts a zero-length hold', async () => {
    const useUI = await load()
    useUI.getState().startWork(2.6, 'Hold', () => {}, () => true)
    expect(useUI.getState().work).toEqual(expect.objectContaining({ left: 3, total: 3 }))

    useUI.getState().startWork(0, 'Hold', () => {}, () => true)
    expect(useUI.getState().work).toEqual(expect.objectContaining({ left: 1, total: 1 }))
  })

  it('finishing early with no running hold does nothing', async () => {
    const useUI = await load()
    expect(() => useUI.getState().finishWorkEarly()).not.toThrow()
    expect(useUI.getState().work).toBeNull()
  })

  it('finishing early without an onDone callback just stops the hold', async () => {
    const useUI = await load()
    const { vibrate } = await sound()
    useUI.getState().startWork(5, 'Hold', undefined, () => true)
    vi.advanceTimersByTime(2000)
    expect(() => useUI.getState().finishWorkEarly()).not.toThrow()
    expect(vibrate).toHaveBeenCalledWith(30)
    expect(useUI.getState().work).toBeNull()
  })

  it('a stopped hold never calls its onDone', async () => {
    const useUI = await load()
    const onDone = vi.fn()
    useUI.getState().startWork(2, 'Hold', onDone, () => true)
    useUI.getState().stopWork()
    vi.advanceTimersByTime(5000)
    useUI.getState().finishWorkEarly()
    expect(onDone).not.toHaveBeenCalled()
    expect(useUI.getState().work).toBeNull()
  })
})

describe('a rest that outlives a reload', () => {
  const reload = async () => {
    vi.resetModules()
    return load()
  }

  it('goes on from the time that is left, with added time counted', async () => {
    const before = await load()
    before.getState().startRest(90, () => false)
    before.getState().addRest(15)
    vi.setSystemTime(Date.now() + 20_000)
    const after = await reload()
    after.getState().resumeRest(() => false)
    expect(after.getState().timer).toMatchObject({ left: 85, total: 105 })
    vi.advanceTimersByTime(5000)
    expect(after.getState().timer?.left).toBe(80)
    after.getState().stopRest()
  })

  it('still knows a rest ran out after a reload, for an hour', async () => {
    const before = await load()
    before.getState().startRest(30, () => false)
    const endsAt = Date.now() + 30_000
    vi.setSystemTime(endsAt + 40_000)
    const late = await reload()
    late.getState().resumeRest(() => false)
    expect(late.getState().restOver).toBe(endsAt)

    vi.setSystemTime(endsAt + 3_600_000)
    const stale = await reload()
    stale.getState().resumeRest(() => false)
    expect(stale.getState().restOver).toBeNull()
  })

  it('starts nothing once the rest is over or was skipped', async () => {
    const before = await load()
    before.getState().startRest(30, () => false)
    vi.setSystemTime(Date.now() + 40_000)
    const late = await reload()
    late.getState().resumeRest(() => false)
    expect(late.getState().timer).toBeNull()

    late.getState().startRest(30, () => false)
    late.getState().stopRest()
    const skipped = await reload()
    skipped.getState().resumeRest(() => false)
    expect(skipped.getState().timer).toBeNull()
  })

  it('never counts longer than the rest when the clock was set back', async () => {
    const before = await load()
    before.getState().startRest(90, () => false)
    vi.setSystemTime(Date.now() - 3_600_000)
    const after = await reload()
    after.getState().resumeRest(() => false)
    vi.advanceTimersByTime(1000)
    expect(after.getState().timer?.left).toBe(89)
    after.getState().stopRest()
  })

  it('ignores a kept rest it cannot read', async () => {
    const useUI = await load()
    for (const bad of ['{', '7', '{"endsAt":"soon","total":90}']) {
      localStorage.setItem('sky_rest', bad)
      useUI.getState().resumeRest(() => false)
      expect(useUI.getState().timer).toBeNull()
    }
  })
})
