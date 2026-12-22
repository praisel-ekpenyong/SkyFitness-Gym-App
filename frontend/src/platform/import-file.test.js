import { describe, expect, it, vi } from 'vitest'
import { catalogueOf } from '../lib/catalogue.ts'
import { importFile } from './import-file.ts'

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
    expect(progress[0]).toEqual({ loaded: 0, total: file.size })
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
  it('rejects with the caller abort reason when it is an Error', async () => {
    const controller = new AbortController()
    controller.abort(new Error('stop here'))
    const file = fileWithChunks(['Date,Exercise,Weight,Reps\n2026-01-05,Bench Press,80,5'])
    await expect(importFile(file, catalogueOf([]), { signal: controller.signal })).rejects.toThrow('stop here')
  })

  it('rejects with an AbortError when the caller abort reason is not an Error', async () => {
    const controller = new AbortController()
    controller.abort('not an error')
    const file = fileWithChunks(['Date,Exercise,Weight,Reps\n2026-01-05,Bench Press,80,5'])
    await expect(importFile(file, catalogueOf([]), { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('still reads Apple Health XML when blank space arrives in an earlier chunk', async () => {
    const file = fileWithChunks([
      ' \n ',
      '<HealthData><Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-01-05 08:00:00 +0000" value="80"/></HealthData>',
    ])
    const parsed = await importFile(file, catalogueOf([]), { unit: 'kg' })
    expect(parsed.bodyweight).toEqual([{ date: '2026-01-05', weight: 80, t: new Date('2026-01-05T08:00:00Z').getTime() }])
  })

  it('keeps multi-byte characters split across chunk boundaries intact', async () => {
    const text = 'Date,Exercise,Weight,Reps,Notes\n2026-01-05,Bench Press,80,5,体重メモ\n'
    const bytes = new TextEncoder().encode(text)
    const splitAt = bytes.indexOf(0xe4) + 1
    const file = {
      size: bytes.byteLength,
      stream: () => new ReadableStream({
        start(controller) {
          controller.enqueue(bytes.slice(0, splitAt))
          controller.enqueue(bytes.slice(splitAt))
          controller.close()
        },
      }),
    }
    const parsed = await importFile(file, catalogueOf([]), { unit: 'kg' })
    expect(parsed.workouts[0].entries[0].notes).toBe('体重メモ')
  })

  it('reports a zero total for a streamed file with no size', async () => {
    const progress = []
    const inner = fileWithChunks(['Date,Exercise,Weight,Reps\n2026-01-05,Bench Press,80,5'])
    const parsed = await importFile({ stream: inner.stream }, catalogueOf([]), {
      unit: 'kg',
      onProgress: reading => progress.push(reading),
    })
    expect(parsed.kind).toBe('workouts')
    expect(progress.at(-1).total).toBe(0)
    expect(progress.at(-1).loaded).toBeGreaterThan(0)
  })

  it('converts Apple Health weights into the caller unit', async () => {
    const file = fileWithChunks([
      '<HealthData><Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-01-05 08:00:00 +0000" value="80"/></HealthData>',
    ])
    const parsed = await importFile(file, catalogueOf([]), { unit: 'lb' })
    expect(parsed.bodyweight).toEqual([{ date: '2026-01-05', weight: 176.4, t: new Date('2026-01-05T08:00:00Z').getTime() }])
  })

  it('releases the stream reader lock when the read finishes', async () => {
    const encoder = new TextEncoder()
    const reader = {
      read: vi.fn()
        .mockResolvedValueOnce({ value: encoder.encode('Date,Exercise,Weight,Reps\n2026-01-05,Bench Press,80,5'), done: false })
        .mockResolvedValueOnce({ value: undefined, done: true }),
      cancel: vi.fn(async () => {}),
      releaseLock: vi.fn(),
    }
    const file = { size: 10, stream: () => ({ getReader: () => reader }) }
    const controller = new AbortController()
    const removeAbortListener = vi.spyOn(controller.signal, 'removeEventListener')
    await expect(importFile(file, catalogueOf([]), { unit: 'kg', signal: controller.signal })).resolves.toMatchObject({ kind: 'workouts' })
    expect(reader.releaseLock).toHaveBeenCalledTimes(1)
    expect(removeAbortListener).toHaveBeenCalledWith('abort', expect.any(Function))
  })

  it('converts CSV weights into the lifter unit', async () => {
    const file = fileWithChunks(['Date,Exercise,Weight,Weight Unit,Reps\n2026-01-05,Bench Press,176.4,lb,5'])
    const parsed = await importFile(file, catalogueOf([]), { unit: 'lb' })
    expect(parsed.workouts[0].entries[0].sets[0].weight).toBe(176.4)
  })

  it('reads no slices at all for an empty file on the fallback path', async () => {
    const slices = []
    const file = {
      size: 0,
      slice: (/** @type {number} */ start, /** @type {number} */ end) => {
        slices.push([start, end])
        return { arrayBuffer: async () => new ArrayBuffer(0) }
      },
    }
    await expect(importFile(file, catalogueOf([]), { unit: 'kg' })).resolves.toMatchObject({ error: 'empty' })
    expect(slices).toEqual([])
  })

  it('reads through Blob slices where streaming is unavailable, bounded by the file size', async () => {
    const bytes = new TextEncoder().encode('Date,Exercise,Weight,Reps\n2026-01-05,Bench Press,80,5')
    const slices = []
    const progress = []
    const file = {
      size: bytes.byteLength,
      slice: (/** @type {number} */ start, /** @type {number} */ end) => {
        slices.push([start, end])
        return { arrayBuffer: async () => bytes.slice(start, end).buffer }
      },
    }
    const parsed = await importFile(file, catalogueOf([]), {
      unit: 'kg',
      onProgress: reading => progress.push(reading),
    })
    expect(parsed).toMatchObject({ kind: 'workouts', workouts: [{ date: '2026-01-05' }] })
    expect(slices).toEqual([[0, bytes.byteLength]])
    expect(progress.at(-1)).toEqual({ loaded: bytes.byteLength, total: bytes.byteLength })
  })

  it('stops reading slices as soon as the caller aborts', async () => {
    const controller = new AbortController()
    const slices = []
    const file = {
      size: 70_000,
      slice: (/** @type {number} */ start, /** @type {number} */ end) => {
        slices.push([start, end])
        return { arrayBuffer: async () => new Uint8Array(end - start).buffer }
      },
    }
    await expect(importFile(file, catalogueOf([]), {
      signal: controller.signal,
      onProgress: reading => { if (reading.loaded) controller.abort() },
    })).rejects.toMatchObject({ name: 'AbortError' })
    expect(slices).toHaveLength(1)
  })

  it('rejects malformed Apple Health XML even when an earlier record was complete', async () => {
    const file = fileWithChunks([
      '<HealthData><Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-01-05 08:00:00 +0000" value="80"/>',
    ])

    await expect(importFile(file, catalogueOf([]))).rejects.toThrow(/XML|Apple Health/i)
  })
})
