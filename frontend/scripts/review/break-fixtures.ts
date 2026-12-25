import { round1 } from '../../src/lib/units.ts'
import { buildSeed } from './lib.mjs'

interface Planned { id: string, rowId?: string, sets: number, reps?: number, weight?: number, sec?: number, min?: number, speed?: number, group?: string, notes?: string }
interface Plan { id: string, name: string, ex: Planned[] }
interface Logged { start: number }
const pad = (n: number) => String(n).padStart(2, '0')
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const daysBefore = (today: string, n: number) => { const [y, m, d] = today.split('-').map(Number); return new Date(y, m - 1, d - n, 18, 5) }

const LONG = 'Seated Single-Arm Cable Row With Neutral Grip and 3-Second Eccentric (Left Side First)'
const NOTE = 'Seat 4, back pad 2, handles on the outer notch. Form check https://example.com/videos/9f8e7d6c5b4a4c3d8e2f1a0b9c8d7e6f?t=142&list=chest-supported-row-setup. Left shoulder clicks past parallel, so stop there and pause for a full second before the next rep.'

const custom = (id: string, name: string, tg: string, desc?: string) => ({ id, name, bodyPart: 'custom', eq: 'custom', custom: true, tg, sm: [], ...(desc ? { desc } : {}) })
const CUSTOM = [
  custom('cxlong', LONG, 'lats', NOTE.repeat(4).slice(0, 1000)),
  custom('cxgerman', 'Schrägbankbrustpressmaschine', 'chest'),
  custom('cxshort', 'T', 'biceps'),
  custom('cxviet', 'Đẩy ngực với tạ đòn trên ghế dốc', 'chest'),
  custom('cxarabic', 'تمرين الضغط بالدمبل على المقعد المائل', 'chest'),
  custom('cxemoji', '👩🏽‍🦽 Seated press', 'front-delts'),
  custom('cxescape', 'Dips <b>weighted</b> & chins', 'triceps'),
  custom('cxcjk', '杠铃卧推', 'chest'),
]

const target = (id: string, sets: number, reps: number, weight: number, more: object = {}): Planned => ({ id, rowId: 'row-' + id, sets, reps, weight, ...more })
const LONG_DAY = [
  target('cxlong', 12, 30, 102.25, { notes: NOTE, side: true, group: 'sg-0-1' }),
  target('cxgerman', 3, 8, 82.25, { group: 'sg-0-1' }),
  target('1679', 4, 12, 22.5),
  target('cxshort', 1, 1, 1.25),
  target('0739', 5, 100, 502.25),
  { id: 'cxviet', rowId: 'row-cxviet', sets: 3, mode: 'time', sec: 5400, weight: 102.5 },
  { id: '3672', rowId: 'row-3672', sets: 2, min: 245, speed: 12.5 },
  target('0251', 3, 25, 0),
  target('cxarabic', 3, 10, 30),
  target('cxescape', 3, 10, 27.5),
]
const ROUTINES = [
  { id: 'r-long', name: 'Upper Body Hypertrophy & Weak Point Specialization (Week 3, Deload)', icon: 'barbell', prog: 'double', ex: LONG_DAY },
  { id: 'r-german', name: 'Oberkörperhypertrophietraining', icon: 'pullup', ex: [target('cxgerman', 1, 1, 40)] },
  { id: 'r-short', name: 'A', icon: 'legs', ex: [target('0043', 5, 5, 100)] },
  { id: 'r-viet', name: 'Ngày đẩy: ngực, vai và tay sau', icon: 'arm', ex: [target('cxviet', 3, 8, 60), target('0025', 3, 8, 60)] },
  { id: 'r-arabic', name: 'تمارين الصدر والكتف', icon: 'barbell', ex: [target('cxarabic', 3, 10, 30)] },
  { id: 'r-emoji', name: '🦵 Legs 🔥', icon: 'legs', ex: [target('0043', 5, 5, 140)] },
  { id: 'r-empty', name: 'Routine', icon: 'barbell', ex: [] },
  { id: 'r-twin', name: 'Upper Body Hypertrophy & Weak Point Specialization (Week 4, Deload)', icon: 'barbell', ex: [target('0025', 3, 8, 60)] },
]

const planNamed = (id: string): Plan => {
  const plan = ROUTINES.find(r => r.id === id)
  if (!plan) throw new Error(`no routine ${id}`)
  return plan
}

let count = 0
const setId = () => 's' + (count++)
const done = (row: object, n: number) => Array.from({ length: n }, () => ({ id: setId(), done: true, ...row }))
const entry = (t: Planned, bump = 0) => {
  const row = t.sec ? { sec: t.sec, weight: t.weight } : t.min ? { min: t.min, speed: t.speed } : { r: t.reps, weight: t.weight ? t.weight + bump : 0 }
  return { id: t.id, target: { ...t }, ...(t.group ? { group: t.group } : {}), ...(t.notes ? { notes: t.notes } : {}), sets: done(row, t.sets) }
}
const workout = (id: string, when: Date, routine: Plan, minutes: number, bump = 0) => ({
  id, date: iso(when), start: +when, end: +when + minutes * 60000, routineId: routine.id, name: routine.name, bw: null, unit: 'kg', entries: routine.ex.map(t => entry(t, bump)),
})
const byStart = (a: Logged, b: Logged) => a.start - b.start

const settings = (today: string) => ({
  schemaVersion: 3, unit: 'kg', restSec: 90, sound: false, keepAwake: false, askWeighIn: false, theme: 'dark', accent: 'lime', body: 'male',
  targetW: null, bodyweight: [], routines: [], week: {}, dayPlan: {}, workouts: [], active: null, customEx: [], gifSize: 'full', favorites: [],
  reminder: { on: false, time: '08:00', tz: null }, effort: null, lastExport: +daysBefore(today, 0), displayName: null, sex: null, birthYear: null,
})

function worst(today: string) {
  count = 0
  const dow = daysBefore(today, 0).getDay()
  const ids = ['r-long', 'r-german', 'r-short', 'r-viet', 'r-arabic', 'r-emoji', 'r-twin']
  const past: Array<[number, string, number]> = [
    [1, 'r-twin', 62], [2, 'r-emoji', 1871], [3, 'r-arabic', 0], [4, 'r-viet', 59], [5, 'r-short', 1], [6, 'r-german', 60], [6, 'r-short', 8],
    [6, 'r-long', 154], [7, 'r-long', 121], [14, 'r-long', 118], [21, 'r-long', 133], [380, 'r-long', 90], [381, 'r-short', 44],
  ]
  return {
    ...settings(today), displayName: 'Aleksandra Wiśniewska-Kow', targetW: 82.5, effort: 'rpe', sex: 'female', birthYear: 1936, customEx: CUSTOM, routines: ROUTINES,
    favorites: ['cxlong', 'cxgerman'],
    week: Object.fromEntries(ids.map((id, i) => [(dow + i) % 7, id])),
    bodyweight: [[400, 104.9], [200, 163.4], [30, 142.3], [9, 42.3], [8, 142.2], [1, 99.9], [0, 100]].map(([n, weight]) => ({ date: iso(daysBefore(today, n)), weight, t: +daysBefore(today, n) })),
    workouts: past.map(([n, id, minutes], i) => workout('w' + i, daysBefore(today, n), planNamed(id), minutes, n > 100 ? -20 : -n)).toSorted(byStart),
  }
}

function mid(today: string) {
  const S = worst(today)
  const entries = LONG_DAY.map(t => ({ ...entry(t), sets: entry(t).sets.map((s, i) => ({ ...s, done: t.id === 'cxlong' && i < 1 })) }))
  return { ...S, active: { id: 'live', date: today, start: Date.now() - 27.4 * 3600000, routineId: 'r-long', name: ROUTINES[0].name, bw: null, unit: 'kg', cur: 0, entries } }
}

const doneToday = (today: string) => {
  const S = worst(today)
  return { ...S, workouts: [...S.workouts, workout('today', new Date(+daysBefore(today, 0) - 14 * 3600000), ROUTINES[0], 154)] }
}

const empty = settings

function one(today: string) {
  count = 0
  const routine = { id: 'r-one', name: 'Full Body', icon: 'barbell', ex: [target('0025', 1, 1, 20)] }
  return {
    ...settings(today), sex: 'male', birthYear: 1996, routines: [routine], week: { [daysBefore(today, 1).getDay()]: 'r-one' },
    workouts: [workout('w-one', daysBefore(today, 1), routine, 1)], bodyweight: [{ date: iso(daysBefore(today, 1)), weight: 80, t: +daysBefore(today, 1) }],
  }
}

function huge(today: string) {
  const S = worst(today)
  const routines = [...ROUTINES, ...Array.from({ length: 52 }, (_, i) => ({ ...ROUTINES[i % 7], id: 'r-extra-' + i, name: `Block ${Math.floor(i / 4) + 1}, day ${i % 4 + 1}` }))]
  const customEx = [...CUSTOM, ...Array.from({ length: 292 }, (_, i) => custom('cxm' + i, `Hammer Strength machine ${i + 1}`, 'chest'))]
  const plain = { id: 'r-short', name: 'A', ex: ['0025', '0043', '0027', '0047', '0334', '0241'].map(id => target(id, 4, 8, 80)) }
  return {
    ...S, routines, customEx,
    workouts: Array.from({ length: 1284 }, (_, i) => workout('h' + i, daysBefore(today, 1 + Math.floor(i * 1.6)), plain, 40 + i % 50, -(i % 60))).toSorted(byStart),
    bodyweight: Array.from({ length: 2000 }, (_, i) => ({ date: iso(daysBefore(today, i)), weight: round1(90 + 8 * Math.sin(i / 90)), t: +daysBefore(today, i) })).toReversed(),
  }
}

export const STATES: Array<[key: string, label: string, build: (today: string) => object]> = [
  ['demo', 'Demo data', today => buildSeed({ today })],
  ['worst', 'Worst case', worst],
  ['mid', 'Mid-workout', mid],
  ['done', 'Done today', doneToday],
  ['empty', 'Empty', empty],
  ['one', 'One', one],
  ['huge', '1,284 workouts', huge],
]

export function fixture(name: string, now = Date.now()) {
  const build = STATES.find(([key]) => key === name)?.[2]
  if (!build) throw new Error(`unknown data "${name}"; use ${STATES.map(([key]) => key).join(', ')}`)
  return { ...build(iso(new Date(now))), _ts: now }
}
