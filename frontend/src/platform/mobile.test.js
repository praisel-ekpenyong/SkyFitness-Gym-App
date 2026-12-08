// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'

const plugin = vi.hoisted(() => ({
  permission: 'granted',
  scheduled: [],
  cancels: 0,
  scheduleError: null,
}))

const fs = vi.hoisted(() => ({
  readData: null,
  readError: null,
  writeError: null,
}))

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    cancel: async () => { plugin.cancels++ },
    checkPermissions: async () => ({ display: plugin.permission }),
    requestPermissions: async () => ({ display: plugin.permission }),
    schedule: async ({ notifications }) => {
      if (plugin.scheduleError) throw plugin.scheduleError
      plugin.scheduled.push(notifications)
    },
  },
}))

vi.mock('@capacitor/filesystem', () => ({
  Filesystem: {
    readFile: async () => {
      if (fs.readError) throw fs.readError
      return { data: fs.readData }
    },
    writeFile: async () => {
      if (fs.writeError) throw fs.writeError
    },
  },
  Directory: { Data: 'DATA', Cache: 'CACHE' },
  Encoding: { UTF8: 'utf8' },
}))

import { createStorage } from './storage.js'
import { LOCAL_KEY } from '../test/fake-storage.js'

const profile = (reminder, week = { 1: 'r1', 4: 'r1' }) => ({
  reminder,
  week,
  routines: [{ id: 'r1', name: 'Push' }],
})

let syncReminder
let nativeSink

beforeEach(async () => {
  vi.resetModules()
  const mobile = await import('./mobile.js')
  nativeSink = mobile.nativeSink
  syncReminder = mobile.syncReminder
  localStorage.clear()
  plugin.permission = 'granted'
  plugin.scheduled = []
  plugin.cancels = 0
  plugin.scheduleError = null
  fs.readData = null
  fs.readError = null
  fs.writeError = null
})

describe('syncReminder', () => {
  it('schedules one weekly reminder per planned weekday', async () => {
    expect(await syncReminder(profile({ on: true, time: '07:30' }))).toBe(true)
    expect(plugin.scheduled).toHaveLength(1)
    expect(plugin.scheduled[0].map(n => n.schedule.on)).toEqual([
      { weekday: 2, hour: 7, minute: 30 },
      { weekday: 5, hour: 7, minute: 30 },
    ])
  })

  it('does not reschedule when a save leaves the reminder unchanged', async () => {
    const S = profile({ on: true, time: '07:30' })
    await syncReminder(S)
    await syncReminder({ ...S, workouts: [{ id: 'w1' }] })
    await syncReminder(S)
    expect(plugin.scheduled).toHaveLength(1)
    expect(plugin.cancels).toBe(1)
  })

  it('reschedules when the time or the week schedule changes', async () => {
    await syncReminder(profile({ on: true, time: '07:30' }))
    await syncReminder(profile({ on: true, time: '18:00' }))
    await syncReminder(profile({ on: true, time: '18:00' }, { 3: 'r1' }))
    expect(plugin.scheduled).toHaveLength(3)
    expect(plugin.scheduled[2].map(n => n.schedule.on.weekday)).toEqual([4])
  })

  it('cancels once when the reminder is switched off, then leaves it alone', async () => {
    await syncReminder(profile({ on: true, time: '07:30' }))
    await syncReminder(profile({ on: false, time: '07:30' }))
    await syncReminder(profile({ on: false, time: '07:30' }))
    expect(plugin.cancels).toBe(2)
    expect(plugin.scheduled).toHaveLength(1)
  })

  it('tries again on the next save when permission was missing', async () => {
    plugin.permission = 'denied'
    const S = profile({ on: true, time: '07:30' })
    expect(await syncReminder(S)).toBe(false)
    plugin.permission = 'granted'
    expect(await syncReminder(S)).toBe(true)
    expect(plugin.scheduled).toHaveLength(1)
  })

  it('always runs when the lifter switches it on, so permission can be asked', async () => {
    const S = profile({ on: true, time: '07:30' })
    await syncReminder(S)
    await syncReminder(S, true)
    expect(plugin.scheduled).toHaveLength(2)
  })
})

describe('nativeSink.read', () => {
  it('reads the saved native file back as the boot copy', async () => {
    const saved = profile({ on: false })
    fs.readData = JSON.stringify(saved)
    expect(await nativeSink.read()).toEqual(saved)
  })

  it('reports no copy when the file is missing or unreadable', async () => {
    fs.readError = new Error('file not found')
    expect(await nativeSink.read()).toBeNull()
    fs.readError = null
    fs.readData = 'not json'
    expect(await nativeSink.read()).toBeNull()
  })

  it('wins a timestamp tie against the running Profile, as the durable mobile copy does', async () => {
    const fileCopy = { _ts: 500, workouts: ['file'] }
    fs.readData = JSON.stringify(fileCopy)
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ _ts: 500, workouts: ['local'] }))
    const storage = createStorage({ sinks: [nativeSink] })
    const out = await storage.load({ running: { _ts: 500, workouts: ['running'] }, overlay: x => x })
    expect(out.state).toEqual(fileCopy)
  })
})

describe('nativeSink.write', () => {
  it('rejects when the native file write fails, and succeeds on a later save', async () => {
    fs.writeError = new Error('disk full')
    await expect(nativeSink.write({ ...profile({ on: false }), _ts: 1 })).rejects.toThrow('disk full')
    fs.writeError = null
    await expect(nativeSink.write({ ...profile({ on: false }), _ts: 2 })).resolves.toBeUndefined()
  })

  it('schedules workout reminders alongside the file write', async () => {
    await nativeSink.write(profile({ on: true, time: '07:30' }))
    expect(plugin.scheduled).toHaveLength(1)
  })

  it('keeps the mirror healthy when reminder scheduling fails', async () => {
    plugin.scheduleError = new Error('notifications unavailable')
    await expect(nativeSink.write(profile({ on: true, time: '08:00' }))).resolves.toBeUndefined()
  })

  it('still updates workout reminders when writing the native file fails', async () => {
    fs.writeError = new Error('disk full')
    await expect(nativeSink.write(profile({ on: true, time: '07:30' }))).rejects.toThrow('disk full')
    expect(plugin.scheduled).toHaveLength(1)
  })
})
