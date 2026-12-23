// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../platform/sound.ts', async orig => ({
  ...(await orig()),
  playSetComplete: vi.fn(),
  playWorkoutComplete: vi.fn(),
  playTimerWarning: vi.fn(),
  playTimerComplete: vi.fn(),
}))

const { useStore } = await import('./useStore.ts')
const { DEF } = await import('../lib/profile/index.ts')
const { useUI } = await import('./useUI.ts')
const { playSetComplete, playWorkoutComplete, playTimerWarning, playTimerComplete } = await import('../platform/sound.ts')

const work = (done = false) => ({ weight: 50, r: 8, done })
const entry = (id, sets, extra = {}) => ({ id, target: { reps: 8, weight: 50 }, sets, ...extra })
const withActive = (entries, extra = {}) => useStore.setState({
  S: { ...DEF, restSec: 75, sound: true, ...extra, active: { id: 'a1', date: '2026-11-16', start: 1, name: 'Push', cur: 0, entries } },
})

describe('store.act runs the effects', () => {
  beforeEach(() => { vi.clearAllMocks(); useUI.setState({ toastMsg: '' }) })
  afterEach(() => { useUI.getState().stopRest(); useUI.getState().stopWork() })

  it('starts rest for the Profile rest time and plays the set sound with the Profile sound setting', () => {
    withActive([entry('a', [work(), work()])], { sound: false })
    const res = useStore.getState().act({ type: 'toggle', entry: 0, set: 0 })
    expect(res.ok).toBe(true)
    expect(useStore.getState().S.active.entries[0].sets[0].done).toBe(true)
    expect(useUI.getState().timer?.total).toBe(75)
    expect(playSetComplete).toHaveBeenCalledWith(false)
  })

  it('starts rest for the Entry\'s own Rest duration when it has one', () => {
    withActive([{ ...entry('a', [work(), work()]), target: { reps: 8, weight: 50, rest: 180 } }])
    useStore.getState().act({ type: 'toggle', entry: 0, set: 0 })
    expect(useUI.getState().timer?.total).toBe(180)
  })

  it('stops rest and returns open-finish for the view after the last set', () => {
    withActive([entry('a', [work(), work()])])
    useUI.getState().startRest(60, () => true)
    useStore.getState().act({ type: 'toggle', entry: 0, set: 0 })
    const last = useStore.getState().act({ type: 'toggle', entry: 0, set: 1 }, () => {})
    expect(last.effects.map(e => e.type)).toContain('open-finish')
    expect(useUI.getState().timer).toBe(null)
  })

  it('throws naming open-finish when the last set is ticked without a sender', () => {
    withActive([entry('a', [work()])])
    expect(() => useStore.getState().act({ type: 'toggle', entry: 0, set: 0 })).toThrow(/open-finish/)
  })

  it('still runs the commands that cannot produce open-finish without a sender', () => {
    withActive([entry('a', [work(true)])])
    const act = c => useStore.getState().act(c)
    expect(() => act({ type: 'note', entry: 0, text: 'x' })).not.toThrow()
    expect(() => act({ type: 'finish' })).not.toThrow()
    useStore.setState({ S: { ...DEF, active: null } })
    expect(() => act({ type: 'begin', name: 'Push', entries: [entry('a', [work()])] })).not.toThrow()
    expect(() => act({ type: 'discard' })).not.toThrow()
  })

  it('shows a notice as a toast', () => {
    withActive([{ id: 'x', target: { mode: 'cardio', min: 20 }, sets: [{ min: 20, done: false }] }, entry('a', [work()])])
    useStore.getState().act({ type: 'toggle', entry: 0, set: 0 })
    expect(useUI.getState().toastMsg).toBe('Cardio logged')
  })

  it('shows a timed-hold notice as a toast', () => {
    withActive([{ id: 'y', target: { mode: 'time', sec: 45 }, sets: [{ sec: 45, done: false }] }, entry('a', [work()])])
    useStore.getState().act({ type: 'toggle', entry: 0, set: 0 })
    expect(useUI.getState().toastMsg).toBe('Hold logged')
  })

  it('finishing stops rest and a running hold, and plays the finish sound', () => {
    withActive([entry('a', [work(true)])])
    useUI.getState().startWork(30, 'Plank', () => {}, () => true)
    const res = useStore.getState().act({ type: 'finish' })
    expect(res.result.workout.entries).toHaveLength(1)
    expect(useUI.getState().work).toBe(null)
    expect(useUI.getState().timer).toBe(null)
    expect(playWorkoutComplete).toHaveBeenCalledWith(true)
    expect(useStore.getState().S.active).toBe(null)
  })

  it('a refused begin changes nothing', () => {
    withActive([entry('a', [work(true)])])
    useUI.getState().startRest(60, () => true)
    expect(useStore.getState().act({ type: 'begin', routineId: null }).ok).toBe(false)
    expect(useStore.getState().S.active.id).toBe('a1')
    expect(useUI.getState().timer).not.toBe(null)
  })
  describe('muting', () => {
    beforeEach(() => { vi.useFakeTimers() })
    afterEach(() => { vi.useRealTimers() })
    const plays = fn => fn.mock.calls.filter(([on]) => on).length

    it('warns with the live sound setting while sound is on', () => {
      withActive([entry('a', [work(), work()])], { restSec: 5, sound: true })
      useStore.getState().act({ type: 'toggle', entry: 0, set: 0 })
      vi.advanceTimersByTime(2_000)
      expect(playTimerWarning).toHaveBeenCalledWith(true)
    })

    it('muting during a rest silences that rest\'s warning and end sounds', () => {
      withActive([entry('a', [work(), work()])], { restSec: 5 })
      useStore.getState().act({ type: 'toggle', entry: 0, set: 0 })
      vi.advanceTimersByTime(1_000)
      useStore.getState().actProfile({ type: 'setField', field: 'sound', value: false })
      vi.advanceTimersByTime(6_000)
      expect(useUI.getState().timer).toBe(null)
      expect(plays(playTimerWarning)).toBe(0)
      expect(plays(playTimerComplete)).toBe(0)
    })

    it('muting during a hold silences that hold\'s warning and end sounds', () => {
      withActive([{ id: '0001', target: { mode: 'time', sec: 5, sets: 1 }, sets: [{ sec: 5, done: false }] }, entry('a', [work()])])
      const send = command => useStore.getState().act(command, send)
      send({ type: 'startHold', entry: 0, set: 0 })
      vi.advanceTimersByTime(1_000)
      useStore.getState().actProfile({ type: 'setField', field: 'sound', value: false })
      vi.advanceTimersByTime(6_000)
      expect(useUI.getState().work).toBe(null)
      expect(plays(playTimerWarning)).toBe(0)
      expect(plays(playTimerComplete)).toBe(0)
    })
  })

  describe('a timed hold', () => {
    const hold = () => ({ id: '0001', target: { mode: 'time', sec: 30, sets: 2 }, sets: [{ sec: 30, done: false }, { sec: 30, done: false }] })
    beforeEach(() => { vi.useFakeTimers() })
    afterEach(() => { vi.useRealTimers() })

    it('refuses to start without a sender, so its finish cannot be lost', () => {
      withActive([hold()])
      expect(() => useStore.getState().act({ type: 'startHold', entry: 0, set: 0 })).toThrow(/A hold needs a sender for its completeHold/)
      expect(useUI.getState().work).toBe(null)
    })

    it('runs for the set\'s seconds and logs it when the time is up', () => {
      withActive([hold()])
      const send = command => useStore.getState().act(command, send)
      send({ type: 'startHold', entry: 0, set: 0 })
      expect(useUI.getState().work).toMatchObject({ total: 30, label: '3/4 sit-up' })
      vi.advanceTimersByTime(31_000)
      expect(useUI.getState().work).toBe(null)
      expect(useStore.getState().S.active.entries[0].sets.map(s => [s.sec, !!s.done])).toEqual([[30, true], [30, false]])
    })

    it('sends its finish through the sender it was started with, so the view sees open-finish', () => {
      withActive([hold()])
      useStore.getState().act({ type: 'toggle', entry: 0, set: 0 })
      const seen = []
      const send = command => { const res = useStore.getState().act(command, send); seen.push(...res.effects.map(e => e.type)); return res }
      send({ type: 'startHold', entry: 0, set: 1 })
      vi.advanceTimersByTime(31_000)
      expect(seen).toContain('open-finish')
    })
  })
})
