import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'

const RUNTIME = [
  '@capacitor/app', '@capacitor/core', '@capacitor/filesystem', '@capacitor/local-notifications', '@capacitor/share',
  '@fontsource-variable/special-gothic', '@fontsource/special-gothic-expanded-one', 'immer', 'react', 'react-dom', 'react-router-dom', 'zustand',
]

it('ships only the agreed runtime dependencies; a new one needs the owner\'s yes and a line here', () => {
  const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8'))
  expect(Object.keys(pkg.dependencies).sort()).toEqual(RUNTIME)
})
