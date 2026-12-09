import { useStore } from './useStore.js'
import { catalogueOfProfile } from '../lib/catalogue.js'

/** @returns {import('../lib/catalogue.js').Catalogue} */
export const useCatalogue = () => useStore(s => catalogueOfProfile(s.S))
