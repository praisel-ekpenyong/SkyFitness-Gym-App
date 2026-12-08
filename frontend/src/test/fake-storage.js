import { createStorage } from '../platform/storage.js'

/** The localStorage key a saved Profile lives under. A literal on purpose: renaming it would strand every lifter's saved log. */
export const LOCAL_KEY = 'gym_state_v1'

/**
 * A storage over one fake mirror, so a test owns its sink and shares no storage state with other tests.
 * @param {{ read?: () => Promise<any> }} [options] - What the mirror reads back at boot; nothing by default.
 * @returns {{ storage: ReturnType<typeof createStorage>, writes: any[] }} The storage and every snapshot its mirror was given.
 */
export function fakeStorage({ read = async () => null } = {}) {
  const writes = []
  const storage = createStorage({ sinks: [{ id: 'fake', rank: 0, read, write: snapshot => { writes.push(snapshot) } }] })
  return { storage, writes }
}
