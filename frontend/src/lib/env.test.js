import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

async function loadEnv(vars = {}) {
  vi.resetModules()
  for (const [key, value] of Object.entries(vars)) vi.stubEnv(key, value)
  const { MOBILE, IMG_BASE, GIF_BASE, BASE_URL, SEED_PLAN } = await import('./env.js')
  return { MOBILE, IMG_BASE, GIF_BASE, BASE_URL, SEED_PLAN }
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('env seam validates every environment-gated behavior', () => {
  it('defaults to web, local media, relative base when nothing is set', async () => {
    const { MOBILE, IMG_BASE, GIF_BASE, BASE_URL } = await loadEnv({
      VITE_MOBILE: '',
      VITE_IMG_BASE: '',
      VITE_GIF_BASE: '',
      BASE_URL: '',
    })
    expect({ mobile: MOBILE, imgBase: IMG_BASE, gifBase: GIF_BASE, baseUrl: BASE_URL }).toEqual({
      mobile: false,
      imgBase: 'media/images/',
      gifBase: 'media/videos/',
      baseUrl: './',
    })
  })

  it('enables the mobile shell only on the exact VITE_MOBILE=1 build flag', async () => {
    expect((await loadEnv({ VITE_MOBILE: '1' })).MOBILE).toBe(true)
    expect((await loadEnv({ VITE_MOBILE: '0' })).MOBILE).toBe(false)
    expect((await loadEnv({ VITE_MOBILE: 'true' })).MOBILE).toBe(false)
    expect((await loadEnv({ VITE_MOBILE: '' })).MOBILE).toBe(false)
  })

  it('normalizes media bases to a trailing slash and falls back on empty values', async () => {
    expect((await loadEnv({ VITE_IMG_BASE: 'custom/img' })).IMG_BASE).toBe('custom/img/')
    expect((await loadEnv({ VITE_IMG_BASE: 'custom/img/' })).IMG_BASE).toBe('custom/img/')
    expect((await loadEnv({ VITE_IMG_BASE: '' })).IMG_BASE).toBe('media/images/')
    expect((await loadEnv({ VITE_GIF_BASE: 'custom/vid' })).GIF_BASE).toBe('custom/vid/')
    expect((await loadEnv({ VITE_GIF_BASE: '' })).GIF_BASE).toBe('media/videos/')
  })

  it('keeps deploy subpath scope correct via BASE_URL with a trailing slash', async () => {
    expect((await loadEnv({ BASE_URL: '' })).BASE_URL).toBe('./')
    expect((await loadEnv({ BASE_URL: '/' })).BASE_URL).toBe('/')
    expect((await loadEnv({ BASE_URL: '/sky/' })).BASE_URL).toBe('/sky/')
    expect((await loadEnv({ BASE_URL: '/sky' })).BASE_URL).toBe('/sky/')
  })

  it('reads a seed plan only outside production, trimmed and never blank', async () => {
    const loadSeedPlanInDev = async value => {
      vi.resetModules()
      const prod = import.meta.env.PROD
      vi.stubEnv('VITE_SEED_PLAN', value)
      import.meta.env.PROD = false
      try {
        const { SEED_PLAN } = await import('./env.js')
        return SEED_PLAN
      } finally {
        import.meta.env.PROD = prod
        vi.unstubAllEnvs()
      }
    }
    expect(await loadSeedPlanInDev('plans/starter.csv')).toBe('plans/starter.csv')
    expect(await loadSeedPlanInDev('  plans/starter.csv  ')).toBe('plans/starter.csv')
    expect(await loadSeedPlanInDev('   ')).toBeUndefined()
    expect(await loadSeedPlanInDev('')).toBeUndefined()
    expect((await loadEnv({ VITE_SEED_PLAN: 'plans/starter.csv', PROD: 'true' })).SEED_PLAN).toBeUndefined()
    expect((await loadEnv({ VITE_SEED_PLAN: 'plans/starter.csv', PROD: true })).SEED_PLAN).toBeUndefined()
  })

  it('reads whitespace-only media bases as unset and trims padded ones', async () => {
    expect((await loadEnv({ VITE_IMG_BASE: '   ' })).IMG_BASE).toBe('media/images/')
    expect((await loadEnv({ VITE_IMG_BASE: '  custom/img  ' })).IMG_BASE).toBe('custom/img/')
    expect((await loadEnv({ BASE_URL: '  /sky  ' })).BASE_URL).toBe('/sky/')
  })

  it('is documented by a tracked example covering every variable', () => {
    const examplePath = resolve(import.meta.dirname, '..', '..', '.env.example')
    expect(existsSync(examplePath)).toBe(true)
    const content = readFileSync(examplePath, 'utf-8')
    for (const key of ['VITE_MOBILE', 'VITE_IMG_BASE', 'VITE_GIF_BASE', 'BASE_URL']) {
      expect(content).toContain(key)
    }
  })
})
