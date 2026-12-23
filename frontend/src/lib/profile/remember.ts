export function rememberByIdentity<R>(read: (value: unknown) => R): (value: unknown) => R {
  const known: WeakMap<object, { answer: R }> = new WeakMap()
  return value => {
    if (!value || typeof value !== 'object') return read(value)
    let kept = known.get(value)
    if (!kept) known.set(value, kept = { answer: read(value) })
    return kept.answer
  }
}
