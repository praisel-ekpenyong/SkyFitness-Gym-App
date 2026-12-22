import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { build } from 'vite'

const frontend = resolve(import.meta.dirname, '..')

async function bundle(nodeEnv) {
  vi.stubEnv('NODE_ENV', nodeEnv)
  const built = await build({
    root: frontend,
    mode: nodeEnv,
    logLevel: 'silent',
    build: {
      write: false,
      copyPublicDir: false,
      minify: false,
      lib: { entry: resolve(frontend, 'src/lib/active-workout.ts'), formats: ['es'] },
    },
  })
  return [built].flat().flatMap(result => 'output' in result ? result.output.map(chunk => 'code' in chunk ? chunk.code : '') : []).join('\n')
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('the Profile invariant checks', () => {
  it('are in a development build and gone from a production one', async () => {
    const markers = ['Profile invariant broken', 'finished-workouts-untouched', 'finishedWorkoutSnapshots']
    const development = await bundle('development')
    const production = await bundle('production')
    expect(markers.filter(marker => development.includes(marker))).toEqual(markers)
    expect(production).toContain('Unknown Active workout command')
    expect(markers.filter(marker => production.includes(marker))).toEqual([])
  })
})
