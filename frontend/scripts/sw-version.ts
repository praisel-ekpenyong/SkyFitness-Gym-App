import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Plugin } from 'vite'

const UNSTAMPED = "const BUILD = { version: 'dev', files: ['manifest.json'] }"
const NOT_LISTED_RE = /\.(webp|html)$/
const ROOT_RE = /^(manifest\.json|icon-\d+\.png)$/

type Build = { version: string, files: string[] }

export function versionOf(outDir: string): Build {
  const files = [
    ...readdirSync(join(outDir, 'assets')).filter(name => !NOT_LISTED_RE.test(name)).map(name => `assets/${name}`),
    ...readdirSync(outDir).filter(name => ROOT_RE.test(name)),
  ].toSorted()
  const hash = createHash('sha256')
  for (const file of ['index.html', ...files]) hash.update(file).update(readFileSync(join(outDir, file)))
  return { version: hash.digest('hex').slice(0, 12), files }
}

export function stampWorker(code: string, build: Build): string {
  if (!code.includes(UNSTAMPED)) throw new Error('sw.js has no unstamped BUILD line, so the build cannot list its files.')
  return code.replace(UNSTAMPED, () => `const BUILD = ${JSON.stringify(build)}`)
}

export function swVersion(): Plugin {
  let outDir = ''
  return {
    name: 'sky-sw-version',
    apply: 'build',
    configResolved(config) { outDir = resolve(config.root, config.build.outDir) },
    writeBundle() {
      const worker = join(outDir, 'sw.js')
      writeFileSync(worker, stampWorker(readFileSync(worker, 'utf8'), versionOf(outDir)))
    },
  }
}
