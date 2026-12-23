const DIRECTIVE = /^(prettier-ignore|@ts-|@vitest-|globals?\s|istanbul\s|c8\s|jsdoc\s|#!)/
const TAGGED = /^@(typedef|type|param|returns?|property|satisfies|import|callback|template)\b\s*/
const BARE = /^@(overload|this|enum)\s*$/
const NAME = /^(\[[\w$.]+(=.*)?\]|[\w$.]+)$/
const NAMES = /^[\w$,\s]*$/

/** @param {string} s */
function depthOf(s) {
  let d = 0
  for (const ch of s) {
    if (ch === '{') d++
    else if (ch === '}') d--
  }
  return d
}

/** @param {string} s */
function typeEnd(s) {
  let d = 0
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '{') d++
    else if (s[i] === '}') {
      d--
      if (d === 0) return i + 1
    }
  }
  return -1
}

/** @param {string} line */
function splitTags(line) {
  const out = []
  let depth = 0
  let start = 0
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '{') depth++
    else if (ch === '}') depth--
    else if (ch === '@' && depth === 0 && i > 0 && /\s/.test(line[i - 1])) {
      out.push(line.slice(start, i).trim())
      start = i
    }
  }
  out.push(line.slice(start).trim())
  return out.filter(Boolean)
}

/** @param {string} tagLine */
function tagVerdict(tagLine) {
  const m = TAGGED.exec(tagLine)
  if (!m) return 'prose'
  let rest = tagLine.slice(m[0].length)
  if (rest.startsWith('{')) {
    const end = typeEnd(rest)
    if (end === -1) return 'open'
    rest = rest.slice(end).trim()
  }
  if (m[1] === 'template') return NAMES.test(rest) ? 'ok' : 'prose'
  return rest === '' || NAME.test(rest) ? 'ok' : 'prose'
}

/** @param {string} value */
function isTypeOnlyJsDoc(value) {
  const lines = value.split('\n')
    .map(l => l.replace(/^\s*\*?\s?/, '').trimEnd())
    .filter(l => l.trim() !== '')
    .flatMap(l => (l.trimStart().startsWith('@') ? splitTags(l.trimStart()) : [l]))
  let open = 0
  for (const line of lines) {
    if (open > 0) {
      open += depthOf(line)
      continue
    }
    if (BARE.test(line)) continue
    const verdict = tagVerdict(line)
    if (verdict === 'open') {
      open = depthOf(line.slice(line.indexOf('{')))
      continue
    }
    if (verdict !== 'ok') return false
  }
  return open === 0
}

/** @typedef {{ type: string, value: string, loc: unknown }} Comment */
/** @typedef {{ sourceCode: { getAllComments: () => Comment[] }, report: (r: { loc: unknown, messageId: string }) => void }} Context */

export default {
  meta: {
    type: 'suggestion',
    schema: [],
    messages: {
      banned: 'Comments are not allowed. Delete it, or move a decision into docs/adr/. Type JSDoc and tool directives are exempt.',
    },
  },
  /** @param {Context} context */
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          const text = comment.value.trim()
          if (comment.type === 'Shebang' || DIRECTIVE.test(text)) continue
          if (comment.type === 'Block' && comment.value.startsWith('*') && isTypeOnlyJsDoc(comment.value)) continue
          context.report({ loc: comment.loc, messageId: 'banned' })
        }
      },
    }
  },
}
