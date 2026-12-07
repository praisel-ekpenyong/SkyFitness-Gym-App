import { useStore } from './useStore.js'
import { catalogueOf } from '../lib/catalogue.js'

/**
 * The Catalogue of the current Profile, for React code. Re-renders only when the custom exercises
 * change, not on other Profile changes.
 * @returns {import('../lib/catalogue.js').Catalogue}
 */
export const useCatalogue = () => catalogueOf(useStore(s => s.S.customEx))
