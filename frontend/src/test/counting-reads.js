/** @template {object} T @param {T[]} rows */
export function countingReads(rows) {
  let count = 0
  const counted = rows.map(row => new Proxy(row, {
    get: (target, key) => { count++; return Reflect.get(target, key) },
    ownKeys: target => { count++; return Reflect.ownKeys(target) },
  }))
  return { rows: counted, reads: () => count, reset: () => { count = 0 } }
}
