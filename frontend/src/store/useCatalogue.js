import { useStore } from './useStore.js'
import { catalogueOfProfile } from '../lib/catalogue.ts'

/** @returns {import('../lib/catalogue.ts').Catalogue} */
export const useCatalogue = () => useStore(s => catalogueOfProfile(s.S))
