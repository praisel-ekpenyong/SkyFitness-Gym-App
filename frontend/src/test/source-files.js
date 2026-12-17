import { readdirSync } from 'node:fs'
import { join } from 'node:path'

const SOURCE = /\.[jt]sx?$/
const TEST = /\.(test|spec)\./

/** @param {string} name */
export const isSourceFile = name => SOURCE.test(name) && !TEST.test(name)

/** @param {string} name */
export const isComponentFile = name => name.endsWith('x') && isSourceFile(name)

/**
 * @param {string} file
 * @returns {'ts' | 'tsx' | 'jsx'}
 */
export function langOf(file) {
  if (file.endsWith('.tsx')) return 'tsx'
  return file.endsWith('.ts') ? 'ts' : 'jsx'
}

/**
 * @param {string} dir
 * @returns {string[]}
 */
export function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'test' ? [] : sourceFiles(path)
    return isSourceFile(entry.name) ? [path] : []
  })
}
