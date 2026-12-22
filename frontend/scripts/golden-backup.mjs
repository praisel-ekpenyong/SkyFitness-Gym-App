import { readFileSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { backupJson, SCHEMA_VERSION } from '../src/lib/profile/index.js'

const fixtures = resolve(import.meta.dirname, '../src/lib/profile/fixtures')
/** @type {import('../src/lib/types.js').Profile} */
const profile = JSON.parse(readFileSync(join(fixtures, 'profile.json'), 'utf8'))

if (profile.schemaVersion !== SCHEMA_VERSION) {
  process.stderr.write(`profile.json is at schema version ${profile.schemaVersion}, Sky is at ${SCHEMA_VERSION}. Update profile.json to the Profile every backup should restore to, then run this again.\n`)
  process.exit(1)
}

const file = join(fixtures, `backup-v${SCHEMA_VERSION}.json`)
writeFileSync(file, backupJson(profile) + '\n')
process.stdout.write(`wrote ${relative(process.cwd(), file)}\n`)
