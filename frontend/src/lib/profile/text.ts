import { isRecord } from './plain.ts'
import { rememberByIdentity } from './remember.ts'

const textOf = (value: unknown) => JSON.stringify(value) as string | undefined

const rowText = rememberByIdentity(row => textOf(row) ?? 'null')

const logText = rememberByIdentity(rows => (Array.isArray(rows) ? `[${rows.map(rowText).join(',')}]` : textOf(rows)))

const LOGS = new Set(['workouts', 'bodyweight'])

export function profileText(stored: unknown): string {
  if (!isRecord(stored)) return textOf(stored) ?? 'null'
  const fields = Object.entries(stored).flatMap(([key, value]) => {
    const text = LOGS.has(key) ? logText(value) : textOf(value)
    return text === undefined ? [] : [`${JSON.stringify(key)}:${text}`]
  })
  return `{${fields.join(',')}}`
}
