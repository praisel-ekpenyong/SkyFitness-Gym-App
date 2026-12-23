import { useStore } from './useStore.ts'
import { catalogueOfProfile } from '../lib/catalogue.ts'
import type { Catalogue } from '../lib/catalogue.ts'

export const useCatalogue = (): Catalogue => useStore(s => catalogueOfProfile(s.S))
