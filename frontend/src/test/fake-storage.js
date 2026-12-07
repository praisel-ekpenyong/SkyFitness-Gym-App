import { createStorage } from '../platform/storage.js'

/**
 * A storage over one fake mirror, so a test owns its sink and shares no storage state with other tests.
 * @param {{ read?: () => Promise<any> }} [options] - What the mirror reads back at boot; nothing by default.
 * @returns {{ storage: ReturnType<typeof createStorage>, writes: any[] }} The storage and every snapshot its mirror was given.
 */
export function fakeStorage({ read = async () => null } = {}) {
  const writes = []
  const storage = createStorage({ sinks: [{ id: 'fake', read, write: snapshot => { writes.push(snapshot) } }] })
  return { storage, writes }
}
