/**
 * @param {string} file
 * @returns {Array<'jsx' | 'typescript'>}
 */
export function parserPlugins(file) {
  if (file.endsWith('.tsx')) return ['typescript', 'jsx']
  return /\.[cm]?ts$/.test(file) ? ['typescript'] : ['jsx']
}
