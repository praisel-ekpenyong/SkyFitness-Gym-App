import { produce } from 'immer'
import { createStore } from 'zustand'
import { act } from '../lib/active-workout.ts'
import { pastProfile } from '../lib/past-workout.ts'
import type { ActiveCommand } from '../lib/active-workout.ts'
import type { Profile } from '../lib/types.ts'

interface PastDraft { past: Profile, changed: boolean, edit: (run: (past: Profile) => unknown) => void, send: (command: ActiveCommand) => void }

const answers = (past: Profile) => JSON.stringify(past.active?.entries.map(e => [e.id, e.sets]))

export const createPastDraft = (S: Profile, date: string, routineId: string | null) => createStore<PastDraft>()((set, get) => {
  const first = pastProfile(S, date, routineId, Date.now())
  const edit = (run: (past: Profile) => unknown) => {
    const past = produce(get().past, draft => { run(draft) })
    set({ past, changed: answers(past) !== answers(first) })
  }
  return { past: first, changed: false, edit, send: command => edit(past => act(past, command)) }
})

export type PastDraftStore = ReturnType<typeof createPastDraft>
