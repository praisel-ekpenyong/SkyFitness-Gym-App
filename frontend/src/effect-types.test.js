import { readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseAst } from 'vite'
import { describe, expect, it } from 'vitest'
import { EFFECT_TYPES as RUNTIME_TYPES } from './lib/effect-types.ts'
import { langOf, sourceFiles } from './test/source-files.js'

const SRC = dirname(fileURLToPath(import.meta.url))
const ACT = 'lib/active-act.ts'
const read = file => readFileSync(join(SRC, file), 'utf8')

const EFFECT_TYPES = ['rest:start', 'rest:stop', 'hold:start', 'hold:stop', 'sound:set', 'sound:finish', 'notice', 'open-finish']
const VIEW_TYPES = ['open-finish']
const COMMAND_TYPES = new Set([
  'addExercise', 'addSet', 'addWarmup', 'begin', 'completeHold', 'discard',
  'editSet', 'finish', 'goTo', 'moveExercise', 'next', 'note',
  'pair', 'prev', 'removeExercise', 'removeSet', 'replaceExercise', 'startHold',
  'stopHold', 'toggle', 'unpair',
])

function walk(node, visit) {
  if (!node || typeof node.type !== 'string') return
  visit(node)
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(child => walk(child, visit))
    else if (value && typeof value === 'object') walk(value, visit)
  }
}

const isString = node => node?.type === 'Literal' && typeof node.value === 'string'
const sorted = set => [...set].sort()

function producedTypes(code, file = 'fixture.js') {
  const types = new Set()
  walk(parseAst(code, { lang: langOf(file) }), node => {
    if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'effect' && isString(node.arguments[0])) {
      types.add(node.arguments[0].value)
    }
  })
  return types
}

function branchTypes(code, name, file = 'fixture.jsx') {
  const types = new Set()
  let found = false
  walk(parseAst(code, { lang: langOf(file) }), node => {
    const body = node.type === 'FunctionDeclaration' && node.id?.name === name ? node.body
      : node.type === 'VariableDeclarator' && node.id.name === name ? node.init : null
    if (!body) return
    found = true
    walk(body, inner => {
      if (inner.type !== 'BinaryExpression' || inner.operator !== '===') return
      const [prop, literal] = isString(inner.right) ? [inner.left, inner.right] : [inner.right, inner.left]
      if (prop.type === 'MemberExpression' && prop.property.name === 'type' && isString(literal)) types.add(literal.value)
    })
  })
  if (!found) throw new Error(`No function named ${name}`)
  return types
}

function effectProblems({ producer, runner, view }) {
  const problems = []
  const branched = new Set([...runner, ...view])
  for (const type of producer) if (!branched.has(type)) problems.push(`${type}: built by active-act.ts, no branch handles it`)
  for (const type of branched) if (!producer.has(type)) problems.push(`${type}: a branch handles it, active-act.ts never builds it`)
  for (const type of view) if (!VIEW_TYPES.includes(type)) problems.push(`${type}: handled in the view, only ${VIEW_TYPES} belong there`)
  for (const type of runner) if (VIEW_TYPES.includes(type)) problems.push(`${type}: handled in runEffects, it belongs to the view`)
  if (sorted(producer).join() !== sorted(EFFECT_TYPES).join()) problems.push(`effect types ${sorted(producer)} are not the closed set ${sorted(EFFECT_TYPES)}`)
  return problems
}

function commandTypes(code, file = 'fixture.js') {
  const keys = new Set()
  walk(parseAst(code, { lang: langOf(file) }), node => {
    if (node.type === 'VariableDeclarator' && node.id.name === 'COMMANDS' && node.init?.type === 'ObjectExpression') {
      for (const p of node.init.properties) keys.add(p.key.name ?? p.key.value)
    }
  })
  return keys
}

function commandProblems(commands, closed) {
  return [
    ...sorted(commands).filter(c => !closed.has(c)).map(c => `${c}: in COMMANDS, not in COMMAND_TYPES`),
    ...sorted(closed).filter(c => !commands.has(c)).map(c => `${c}: in COMMAND_TYPES, not in COMMANDS`),
  ]
}

const current = () => ({
  producer: producedTypes(read(ACT), ACT),
  runner: branchTypes(read('store/effects.ts'), 'runEffects', 'store/effects.ts'),
  view: branchTypes(read('views/Workout.tsx'), 'send', 'views/Workout.tsx'),
})

describe('effect types', () => {
  it('fail when the producer builds a type no branch handles', () => {
    const tree = current()
    const producer = producedTypes("const a = [effect('rest:start'), effect('rest:pause', { sec: 5 })]")
    expect(producer).toEqual(new Set(['rest:start', 'rest:pause']))
    expect(effectProblems({ ...tree, producer: new Set([...tree.producer, ...producer]) }))
      .toContain('rest:pause: built by active-act.ts, no branch handles it')
  })

  it('fail when a branch handles a type the producer never builds', () => {
    const tree = current()
    const runner = branchTypes("function runEffects(effects) { for (const e of effects) if (e.type === 'rest:pause') stop() }", 'runEffects')
    expect(effectProblems({ ...tree, runner: new Set([...tree.runner, ...runner]) }))
      .toContain('rest:pause: a branch handles it, active-act.ts never builds it')
  })

  it('fail when a type is handled on the wrong side of the view boundary', () => {
    const tree = current()
    const view = branchTypes("const send = c => { if (res.effects.some(e => e.type === 'rest:stop')) stop() }", 'send')
    expect(effectProblems({ ...tree, view: new Set([...tree.view, ...view]) }))
      .toContain('rest:stop: handled in the view, only open-finish belong there')
    expect(effectProblems({ ...tree, runner: new Set([...tree.runner, 'open-finish']) }))
      .toContain('open-finish: handled in runEffects, it belongs to the view')
  })

  it('are the closed set, each handled, open-finish in the view', () => {
    expect(effectProblems(current())).toEqual([])
  })

  it('are the same set the check in act accepts', () => {
    expect([...RUNTIME_TYPES].sort()).toEqual([...EFFECT_TYPES].sort())
  })
})

describe('command types', () => {
  it('fail on a command the closed set does not list', () => {
    const commands = commandTypes("const COMMANDS = { begin, 'pause': (S) => S }")
    expect(commands).toEqual(new Set(['begin', 'pause']))
    expect(commandProblems(new Set([...commandTypes(read(ACT), ACT), ...commands]), COMMAND_TYPES))
      .toEqual(['pause: in COMMANDS, not in COMMAND_TYPES'])
  })

  it('fail on a closed-set command COMMANDS lacks', () => {
    const commands = commandTypes(read(ACT), ACT)
    commands.delete('unpair')
    expect(commandProblems(commands, COMMAND_TYPES)).toEqual(['unpair: in COMMAND_TYPES, not in COMMANDS'])
  })

  it('are the keys of COMMANDS and nothing else', () => {
    expect(COMMAND_TYPES).toContain('completeHold')
    expect(commandProblems(commandTypes(read(ACT), ACT), COMMAND_TYPES)).toEqual([])
  })
})

const TIMER_CONTROLS = new Set(['startRest', 'stopRest', 'startWork', 'stopWork', 'finishWorkEarly', 'addRest'])
const TIMER_ALLOW = {
  'store/useUI.ts': TIMER_CONTROLS,
  'store/effects.ts': TIMER_CONTROLS,
  'components/RestTimer.tsx': new Set(['stopRest', 'stopWork', 'finishWorkEarly', 'addRest']),
  'views/Workout.tsx': new Set(['startRest', 'stopRest']),
}

function timerNamesIn(code, file) {
  const names = new Set()
  walk(parseAst(code, { lang: langOf(file) }), node => {
    if (node.type === 'Identifier' && TIMER_CONTROLS.has(node.name)) names.add(node.name)
  })
  return names
}

function timerProblems(files) {
  return files.flatMap(({ rel, code }) => {
    const allowed = TIMER_ALLOW[rel] ?? new Set()
    return [...timerNamesIn(code, rel)].filter(name => !allowed.has(name)).map(name => `${rel}: ${name} touches a timer outside runEffects; return an effect from act instead`)
  })
}

describe('timer controls', () => {
  it('fail when a file outside the allowlist touches a timer', () => {
    expect(timerProblems([{ rel: 'sheets/session.tsx', code: 'useUI.getState().stopWork()' }]))
      .toEqual(['sheets/session.tsx: stopWork touches a timer outside runEffects; return an effect from act instead'])
    expect(timerProblems([{ rel: 'views/Workout.tsx', code: 'useUI.getState().stopWork()' }]))
      .toEqual(['views/Workout.tsx: stopWork touches a timer outside runEffects; return an effect from act instead'])
    expect(timerProblems([{ rel: 'lib/a.ts', code: 'export const f = <T>(x: T): T => { useUI.getState().stopWork(); return x }' }]))
      .toEqual(['lib/a.ts: stopWork touches a timer outside runEffects; return an effect from act instead'])
  })

  it('are touched only by the runner, the timer store, the timer UI and the logging page that hosts it', () => {
    const files = sourceFiles(SRC).map(path => ({
      rel: relative(SRC, path).split('/').join('/'),
      code: readFileSync(path, 'utf8'),
    }))
    expect(timerProblems(files)).toEqual([])
  })
})
