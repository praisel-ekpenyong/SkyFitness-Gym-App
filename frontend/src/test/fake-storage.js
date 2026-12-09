import { createStorage } from '../platform/storage.js'

export const LOCAL_KEY = 'gym_state_v1'

/**
 * @param {{ read?: () => Promise<any> }} [options]
 * @returns {{ storage: ReturnType<typeof createStorage>, writes: any[] }}
 */
export function fakeStorage({ read = async () => null } = {}) {
  const writes = []
  const storage = createStorage({ sinks: [{ id: 'fake', rank: 0, read, write: snapshot => { writes.push(snapshot) } }] })
  return { storage, writes }
}
