import { produce } from 'immer'
import { toStoredProfile } from '../lib/profile/index.ts'
import { appStorage, useStore } from '../store/useStore.ts'

/** @param {(draft: import('immer').Draft<import('../lib/types.ts').Profile>) => void} edit */
export function seedProfile(edit) {
  const S = produce(useStore.getState().S, draft => {
    edit(draft)
    draft._ts = Date.now()
  })
  appStorage.save(toStoredProfile(S))
  useStore.setState({ S })
}
