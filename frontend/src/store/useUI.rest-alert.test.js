// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const plugin = vi.hoisted(() => ({
  permission: 'granted',
  answer: 'granted',
  requests: 0,
  error: null,
  pending: new Map(),
}))

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: async () => ({ display: plugin.permission }),
    requestPermissions: async () => {
      plugin.requests++
      plugin.permission = plugin.answer
      return { display: plugin.permission }
    },
    schedule: async ({ notifications }) => {
      if (plugin.error) throw plugin.error
      for (const n of notifications) plugin.pending.set(n.id, n)
    },
    cancel: async ({ notifications }) => {
      if (plugin.error) throw plugin.error
      for (const n of notifications) plugin.pending.delete(n.id)
    },
  },
}))

const START = new Date('2026-03-02T10:00:00Z').getTime()
let useUI

const settle = async () => {
  for (let i = 0; i < 3; i++) {
    await vi.dynamicImportSettled()
    await vi.advanceTimersByTimeAsync(0)
  }
}
const pass = async sec => { await vi.advanceTimersByTimeAsync(sec * 1000); await settle() }
const setHidden = hidden => {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden })
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: hidden ? 'hidden' : 'visible' })
  document.dispatchEvent(new Event('visibilitychange'))
}
const alerts = () => [...plugin.pending.values()].map(n => (n.schedule.at.getTime() - START) / 1000)
const rest = async sec => { useUI.getState().startRest(sec, () => false); await settle() }

const load = async mobile => {
  vi.stubEnv('VITE_MOBILE', mobile)
  vi.resetModules()
  ;({ useUI } = await import('./useUI.ts'))
}

beforeEach(async () => {
  vi.useFakeTimers({ now: START })
  Object.assign(plugin, { permission: 'granted', answer: 'granted', requests: 0, error: null })
  plugin.pending.clear()
  setHidden(false)
  await load('1')
})

afterEach(async () => {
  useUI.getState().stopRest()
  useUI.getState().stopWork()
  await settle()
  setHidden(false)
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('native rest alert', () => {
  it('schedules one alert for the end of the Rest', async () => {
    await rest(90)
    expect(alerts()).toEqual([90])
    const [alert] = plugin.pending.values()
    expect(alert.title).toBe('Time for your next set')
    expect(alert.schedule.allowWhileIdle).toBe(true)
    expect([100, 101, 102, 103, 104, 105, 106]).not.toContain(alert.id)
  })

  it('moves the alert when the Rest is extended or shortened', async () => {
    await rest(90)
    useUI.getState().addRest(15)
    await settle()
    expect(alerts()).toEqual([105])
    useUI.getState().addRest(-15)
    await settle()
    expect(alerts()).toEqual([90])
  })

  it('keeps only the newest Rest pending', async () => {
    await rest(90)
    await rest(60)
    expect(alerts()).toEqual([60])
  })

  it.each([
    ['skipped', ui => ui.stopRest()],
    ['shortened to nothing', ui => ui.addRest(-120)],
    ['replaced by a Hold timer', ui => ui.startWork(30, 'Plank', () => {}, () => false)],
  ])('leaves no alert when the Rest is %s', async (_, end) => {
    await rest(90)
    end(useUI.getState())
    await settle()
    expect(alerts()).toEqual([])
  })

  it('leaves no alert when the Rest is skipped before scheduling has finished', async () => {
    useUI.getState().startRest(90, () => false)
    useUI.getState().stopRest()
    await settle()
    expect(alerts()).toEqual([])
  })

  it('withdraws the alert before it can show when Sky is on screen', async () => {
    await rest(10)
    await pass(9)
    expect(alerts()).toEqual([])
  })

  it('withdraws the alert when a shortened Rest is about to end on screen', async () => {
    await rest(16)
    useUI.getState().addRest(-15)
    await settle()
    expect(alerts()).toEqual([])
  })

  it('leaves the alert to the OS when the Rest ends with Sky in the background', async () => {
    await rest(10)
    setHidden(true)
    await pass(12)
    expect(useUI.getState().timer).toBeNull()
    expect(alerts()).toEqual([10])
  })

  it('withdraws a late alert when the lifter is back after the Rest ended', async () => {
    await rest(10)
    setHidden(true)
    await pass(12)
    setHidden(false)
    await settle()
    expect(alerts()).toEqual([])
  })

  it('keeps the alert when the lifter looks back during the Rest', async () => {
    await rest(90)
    setHidden(true)
    await pass(30)
    setHidden(false)
    await settle()
    expect(alerts()).toEqual([90])
  })

  it('asks for permission at the first Rest only', async () => {
    plugin.permission = 'prompt'
    plugin.answer = 'denied'
    await rest(90)
    await rest(90)
    expect(plugin.requests).toBe(1)
    expect(alerts()).toEqual([])
    expect(useUI.getState().timer.left).toBe(90)
    expect(useUI.getState().toastMsg).toBe('')
  })

  it('does not ask again after an earlier refusal', async () => {
    plugin.permission = 'prompt-with-rationale'
    await rest(90)
    expect(plugin.requests).toBe(0)
  })

  it('schedules once permission is granted', async () => {
    plugin.permission = 'prompt'
    await rest(90)
    expect(alerts()).toEqual([90])
  })

  it('keeps the Rest timer running when the plugin fails, and recovers on the next Rest', async () => {
    plugin.error = new Error('unavailable')
    await rest(90)
    await pass(5)
    expect(useUI.getState().timer.left).toBe(85)
    plugin.error = null
    await rest(60)
    expect(alerts()).toEqual([65])
  })

  it('does nothing in the web build', async () => {
    await load('')
    plugin.permission = 'prompt'
    await rest(90)
    expect(plugin.requests).toBe(0)
    expect(alerts()).toEqual([])
  })
})
