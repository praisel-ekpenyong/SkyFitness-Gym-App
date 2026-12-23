// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'

const plugin = vi.hoisted(() => ({
  permission: 'granted',
  checkPermission: null,
  requestPermission: null,
  requests: 0,
  scheduled: [],
  cancels: 0,
  cancelCalls: [],
  cancelError: null,
  scheduleError: null,
}))

const fs = vi.hoisted(() => ({
  readData: null,
  readError: null,
  writeError: null,
  writes: [],
  readArgs: null,
}))

const share = vi.hoisted(() => ({ calls: [] }))

vi.mock('@capacitor/share', () => ({
  Share: { share: async (/** @type {any} */ o) => { share.calls.push(o) } },
}))

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    cancel: async (/** @type {any} */ args) => { plugin.cancels++; plugin.cancelCalls.push(args); if (plugin.cancelError) throw plugin.cancelError },
    checkPermissions: async () => ({ display: plugin.checkPermission ?? plugin.permission }),
    requestPermissions: async () => { plugin.requests++; return { display: plugin.requestPermission ?? plugin.permission } },
    schedule: async ({ notifications }) => {
      if (plugin.scheduleError) throw plugin.scheduleError
      plugin.scheduled.push(notifications)
    },
  },
}))

vi.mock('@capacitor/filesystem', () => ({
  Filesystem: {
    readFile: async (/** @type {any} */ args) => {
      fs.readArgs = args
      if (fs.readError) throw fs.readError
      return { data: fs.readData }
    },
    writeFile: async (/** @type {any} */ args) => {
      if (fs.writeError) throw fs.writeError
      fs.writes.push(args)
      return { uri: 'file:///cache/' + args.path }
    },
  },
  Directory: { Data: 'DATA', Cache: 'CACHE' },
  Encoding: { UTF8: 'utf8' },
}))

import { createStorage } from './storage.ts'
import { LOCAL_KEY } from '../test/fake-storage.js'

const profile = (reminder, week = { 1: 'r1', 4: 'r1' }) => ({
  reminder,
  week,
  routines: [{ id: 'r1', name: 'Push' }],
})

let syncReminder
let nativeSink
let shareExport

beforeEach(async () => {
  vi.resetModules()
  const mobile = await import('./mobile.ts')
  nativeSink = mobile.nativeSink
  syncReminder = mobile.syncReminder
  shareExport = mobile.shareExport
  localStorage.clear()
  plugin.permission = 'granted'
  plugin.checkPermission = null
  plugin.requestPermission = null
  plugin.requests = 0
  plugin.scheduled = []
  plugin.cancels = 0
  plugin.cancelCalls = []
  plugin.cancelError = null
  plugin.scheduleError = null
  share.calls = []
  fs.readData = null
  fs.readError = null
  fs.writeError = null
  fs.writes = []
  fs.readArgs = null
})

describe('syncReminder', () => {
  it('schedules one weekly reminder per planned weekday', async () => {
    expect(await syncReminder(profile({ on: true, time: '07:30' }))).toBe(true)
    expect(plugin.scheduled).toHaveLength(1)
    expect(plugin.scheduled[0].map(n => n.schedule.on)).toEqual([
      { weekday: 2, hour: 7, minute: 30 },
      { weekday: 5, hour: 7, minute: 30 },
    ])
    expect(plugin.scheduled[0].map(n => n.title)).toEqual(['Workout day', 'Workout day'])
    expect(plugin.scheduled[0].map(n => n.body)).toEqual([
      'Push is on the plan today — let’s go!',
      'Push is on the plan today — let’s go!',
    ])
    expect(plugin.scheduled[0].map(n => n.id)).toEqual([101, 104])
    expect(plugin.scheduled[0].map(n => n.schedule.allowWhileIdle)).toEqual([true, true])
    expect(plugin.requests).toBe(0)
    expect(plugin.cancelCalls).toEqual([{ notifications: [100, 101, 102, 103, 104, 105, 106].map(id => ({ id })) }])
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
    expect(plugin.requests).toBe(0)
  })

  it('reminds at eight in the morning when no reminder time was saved', async () => {
    expect(await syncReminder(profile({ on: true }))).toBe(true)
    expect(plugin.scheduled[0].map(n => n.schedule.on)).toEqual([
      { weekday: 2, hour: 8, minute: 0 },
      { weekday: 5, hour: 8, minute: 0 },
    ])
  })

  it('cancels any scheduled reminders for a Profile with no reminder setting at all', async () => {
    const S = { week: { 1: 'r1' }, routines: [{ id: 'r1', name: 'Push' }] }
    expect(await syncReminder(S)).toBe(true)
    expect(await syncReminder(S)).toBe(true)
    expect(plugin.cancels).toBe(1)
    expect(plugin.scheduled).toEqual([])
  })

  it('asks for permission only on the interactive retry, never on a plain save', async () => {
    plugin.checkPermission = 'denied'
    plugin.requestPermission = 'granted'
    const S = profile({ on: true, time: '07:30' })
    expect(await syncReminder(S)).toBe(false)
    expect(plugin.requests).toBe(0)
    expect(plugin.scheduled).toEqual([])
    expect(await syncReminder(S, true)).toBe(true)
    expect(plugin.requests).toBe(1)
    expect(plugin.scheduled).toHaveLength(1)
  })

  it('schedules nothing, once, when reminders are on but no weekday is planned', async () => {
    const S = profile({ on: true, time: '07:30' }, {})
    expect(await syncReminder(S)).toBe(true)
    expect(await syncReminder(S)).toBe(true)
    expect(plugin.cancels).toBe(1)
    expect(plugin.scheduled).toEqual([])
  })

  it('reports failure when scheduling itself is refused', async () => {
    plugin.scheduleError = new Error('notifications unavailable')
    expect(await syncReminder(profile({ on: true, time: '07:30' }))).toBe(false)
  })

  it('still schedules when cancelling the previous reminders is refused', async () => {
    plugin.cancelError = new Error('cancel refused')
    expect(await syncReminder(profile({ on: true, time: '07:30' }))).toBe(true)
    expect(plugin.scheduled).toHaveLength(1)
  })

  it('tries again on a later plain save after an interactive retry was refused permission', async () => {
    const S = profile({ on: true, time: '07:30' })
    expect(await syncReminder(S)).toBe(true)
    plugin.permission = 'denied'
    expect(await syncReminder(S, true)).toBe(false)
    plugin.permission = 'granted'
    expect(await syncReminder(S)).toBe(true)
    expect(plugin.scheduled).toHaveLength(2)
  })
})

describe('shareExport', () => {
  it('writes the export to the cache folder and shares that file', async () => {
    await shareExport('{"a":1}', 'a.json')
    expect(fs.writes).toEqual([{ path: 'a.json', directory: 'CACHE', data: '{"a":1}', encoding: 'utf8' }])
    expect(share.calls).toEqual([{ title: 'a.json', url: 'file:///cache/a.json' }])
  })
})

const noFile = () => Object.assign(new Error("'readFile' failed because file does not exist."), { code: 'OS-PLUG-FILE-0008' })

describe('nativeSink.read', () => {
  it('reads the saved native file back as the boot copy', async () => {
    const saved = profile({ on: false })
    fs.readData = JSON.stringify(saved)
    expect(await nativeSink.read()).toEqual(saved)
    expect(fs.readArgs).toEqual({ path: 'sky-state.json', directory: 'DATA', encoding: 'utf8' })
  })

  it('reports itself by id when the native file holds no copy', async () => {
    fs.readError = noFile()
    const storage = createStorage({ sinks: [nativeSink] })
    const out = await storage.load({ running: () => ({}), overlay: x => x })
    expect(out.missing.map(s => s.id)).toEqual(['native'])
  })

  it.each([
    ['its code', () => Object.assign(new Error('read failed'), { code: 'OS-PLUG-FILE-0008' })],
    ['its words', () => new Error("'readFile' failed because file at 'sky-state.json' does not exist.")],
  ])('reports no copy when the phone says there is no file, by %s', async (_, failure) => {
    fs.readError = failure()
    expect(await nativeSink.read()).toBeNull()
  })

  it('rejects when the file is there and cannot be read, so nothing is saved over it', async () => {
    fs.readError = Object.assign(new Error('input/output error'), { code: 'OS-PLUG-FILE-0013' })
    await expect(nativeSink.read()).rejects.toThrow('input/output error')
    fs.readError = null
    fs.readData = '{"workouts":[{"id":"w1"'
    await expect(nativeSink.read()).rejects.toThrow()
  })

  it('wins a timestamp tie against the running Profile, as the durable mobile copy does', async () => {
    const fileCopy = { _ts: 500, workouts: ['file'] }
    fs.readData = JSON.stringify(fileCopy)
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ _ts: 500, workouts: ['local'] }))
    const storage = createStorage({ sinks: [nativeSink] })
    const out = await storage.load({ running: () => ({ _ts: 500, workouts: ['running'] }), overlay: x => x })
    expect(out.state).toEqual(fileCopy)
  })
})

describe('nativeSink.write', () => {
  it('rejects when the native file write fails, and succeeds on a later save', async () => {
    fs.writeError = new Error('disk full')
    await expect(nativeSink.write({ ...profile({ on: false }), _ts: 1 })).rejects.toThrow('disk full')
    fs.writeError = null
    await expect(nativeSink.write({ ...profile({ on: false }), _ts: 2 })).resolves.toBeUndefined()
    expect(fs.writes).toHaveLength(1)
    expect(fs.writes[0]).toMatchObject({ path: 'sky-state.json', directory: 'DATA', encoding: 'utf8' })
    expect(JSON.parse(fs.writes[0].data)._ts).toBe(2)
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
