import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sourceFiles } from './test/source-files.js'

const SRC = dirname(fileURLToPath(import.meta.url))
const HOMES = new Set(['lib/catalogue.js', 'store/useCatalogue.js'])
const PRIMITIVE = /\bcatalogueOf\b/

describe('reading the Catalogue', () => {
  it('goes through useCatalogue or catalogueOfProfile; only the catalogue module and the hook name catalogueOf', () => {
    const offenders = sourceFiles(SRC)
      .map(file => relative(SRC, file))
      .filter(rel => !HOMES.has(rel))
      .filter(rel => PRIMITIVE.test(readFileSync(join(SRC, rel), 'utf8')))
    expect(offenders).toEqual([])
  })
})
