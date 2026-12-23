import { onTestFinished } from 'vitest'
import { useStore } from '../store/useStore.js'

export function refuseProfileCommands() {
  const { actProfile } = useStore.getState()
  onTestFinished(() => useStore.setState({ actProfile }))
  useStore.setState({ actProfile: () => ({ ok: false }) })
}
