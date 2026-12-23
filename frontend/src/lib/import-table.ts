export type Delimiter = ',' | ';'

export function delimiterOf(text: string): Delimiter {
  let quoted = false, commas = 0, semicolons = 0
  for (const c of text.replace(/^[\uFEFF\s]+/, '')) {
    if (c === '"') quoted = !quoted
    else if (quoted) continue
    else if (c === '\n' || c === '\r') break
    else if (c === ',') commas++
    else if (c === ';') semicolons++
  }
  return semicolons > commas ? ';' : ','
}

export function parseCSV(text: string, delimiter: Delimiter): string[][] {
  const rows = []
  let row = [], field = '', quoted = false
  const s = String(text).replace(/^\uFEFF/, '')
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++ } else quoted = false }
      else field += c
    } else if (c === '"' && !field.trim()) { quoted = true; field = '' }
    else if (c === delimiter) { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some(x => x !== '')) rows.push(row)
      row = []
    } else field += c
  }
  row.push(field)
  if (row.some(x => x !== '')) rows.push(row)
  return rows
}
