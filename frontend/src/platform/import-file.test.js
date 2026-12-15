import { describe, expect, it } from 'vitest'
import { catalogueOf } from '../lib/catalogue.js'
import { importFile } from './import-file.js'

const fileWithChunks = chunks => {
  const encoded = chunks.map(chunk => new TextEncoder().encode(chunk))
  const size = encoded.reduce((sum, chunk) => sum + chunk.byteLength, 0)
  let index = 0
  return {
    size,
    stream: () => new ReadableStream({
      pull(controller) {
        if (index === encoded.length) controller.close()
        else controller.enqueue(encoded[index++])
      },
    }),
  }
}

describe('browser file-import seam', () => {
  it('streams Apple Health records and reports byte progress', async () => {
    const chunks = [
      '<HealthData><!-- 体重 -->',
      '<Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-01-05 08:00:00 +0000" value="80"/></HealthData>',
    ]
    const file = fileWithChunks([
      ...chunks,
    ])
    const progress = []

    const parsed = await importFile(file, catalogueOf([]), {
      unit: 'kg',
      onProgress: reading => progress.push(reading),
    })

    expect(parsed.bodyweight).toEqual([{ date: '2026-01-05', weight: 80, t: new Date('2026-01-05T08:00:00Z').getTime() }])
    expect(progress.at(-1)).toEqual({ loaded: file.size, total: file.size })
    expect(progress[1].loaded).toBe(new TextEncoder().encode(chunks[0]).byteLength)
    expect(progress[1].loaded).toBeGreaterThan(chunks[0].length)
  })

  it('keeps workout CSV imports on the same file-import path', async () => {
    const file = fileWithChunks(['Date,Exercise,Weight,Reps\n2026-01-05,Bench Press,80,5'])

    await expect(importFile(file, catalogueOf([]), { unit: 'kg' })).resolves.toMatchObject({
      kind: 'workouts',
      workouts: [{ date: '2026-01-05', entries: [{ sets: [{ weight: 80, r: 5 }] }] }],
    })
  })

  it('imports a workout CSV whose first header cell starts with < as workouts, set by set (#508)', async () => {
    const file = fileWithChunks([
      '<Exercise Name,Date,Weight kg,Reps,Sets\nBarbell Bench Press,2026-06-15,60,10,3\nBarbell Bench Press,2026-06-15,60,8,3\n',
    ])

    await expect(importFile(file, catalogueOf([]), { unit: 'kg' })).resolves.toMatchObject({
      kind: 'workouts',
      workouts: [{ entries: [{ sets: [
        { weight: 60, r: 10, done: true },
        { weight: 60, r: 8, done: true },
      ] }] }],
    })
  })

  it('imports a bodyweight CSV whose first header cell starts with < as weigh-ins (#508)', async () => {
    const file = fileWithChunks(['<Date,Weight\n2026-03-10,75.5\n'])

    await expect(importFile(file, catalogueOf([]), { unit: 'kg' })).resolves.toMatchObject({
      kind: 'bodyweight',
      bodyweight: [{ date: '2026-03-10', weight: 75.5 }],
    })
  })

  it('cancels the active file read and rejects without returning partial records', async () => {
    const controller = new AbortController()
    let cancelled = false
    const chunk = new TextEncoder().encode('<HealthData>')
    const file = {
      size: chunk.byteLength + 1,
      stream: () => new ReadableStream({
        start(stream) { stream.enqueue(chunk) },
        cancel() { cancelled = true },
      }),
    }

    await expect(importFile(file, catalogueOf([]), {
      signal: controller.signal,
      onProgress: reading => { if (reading.loaded) controller.abort() },
    })).rejects.toMatchObject({ name: 'AbortError' })
    expect(cancelled).toBe(true)
  })

  it('rejects a failed read instead of returning records read before the failure', async () => {
    const file = {
      size: 20,
      stream: () => new ReadableStream({
        start(stream) { stream.error(new Error('disk read failed')) },
      }),
    }

    await expect(importFile(file, catalogueOf([]))).rejects.toThrow('disk read failed')
  })

  it('rejects a file truncated inside the Apple Health opener as malformed XML', async () => {
    const file = fileWithChunks(['<HealthData'])

    await expect(importFile(file, catalogueOf([]))).rejects.toThrow(/XML|Apple Health/i)
  })

  it('rejects malformed Apple Health XML when the opener is split across chunks', async () => {
    const file = fileWithChunks([
      '<Hea',
      'lthData><Record type="HKQuantityTypeIdentifierHeight" unit="cm" startDate="2026-01-05 08:00:00 +0000" value="180"/>',
    ])

    await expect(importFile(file, catalogueOf([]))).rejects.toThrow(/XML|Apple Health/i)
  })

  it('rejects malformed Apple Health XML even when an earlier record was complete', async () => {
    const file = fileWithChunks([
      '<HealthData><Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-01-05 08:00:00 +0000" value="80"/>',
    ])

    await expect(importFile(file, catalogueOf([]))).rejects.toThrow(/XML|Apple Health/i)
  })
})
