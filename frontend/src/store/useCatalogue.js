import { useStore } from './useStore.js'
import { catalogueOfProfile } from '../lib/catalogue.js'

/**
 * The Catalogue of the current Profile, for React code. The selector returns the memoized Catalogue,
 * so the component re-renders only when the custom exercises change, not on other Profile changes.
 * @returns {import('../lib/catalogue.js').Catalogue}
 */
export const useCatalogue = () => useStore(s => catalogueOfProfile(s.S))
