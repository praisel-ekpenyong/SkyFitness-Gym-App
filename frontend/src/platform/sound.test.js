import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

let vibrate, playSetComplete, playTimerWarning, playTimerComplete, playWorkoutComplete

describe('sound and haptics engine', () => {
  let createdOscillators
  let createdGains
  let resumedCount
  let destination
  let audioContextInstances

  beforeEach(async () => {
    vi.resetModules()
    ;({ vibrate, playSetComplete, playTimerWarning, playTimerComplete, playWorkoutComplete } = await import('./sound.js'))
    createdOscillators = []
    createdGains = []
    resumedCount = 0
    destination = { id: 'destination' }
    audioContextInstances = []

    class FakeGainNode {
      constructor() {
        this.gain = {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        }
        this.connectedTo = null
      }
      connect(target) {
        this.connectedTo = target
      }
    }

    class FakeOscillatorNode {
      constructor() {
        this.frequency = { value: 0 }
        this.type = ''
        this.connectedTo = null
        this.startedAt = null
        this.stoppedAt = null
      }
      connect(target) {
        this.connectedTo = target
      }
      start(t) {
        this.startedAt = t
      }
      stop(t) {
        this.stoppedAt = t
      }
    }

    class FakeAudioContext {
      constructor() {
        this.state = 'suspended'
        this.currentTime = 100
        this.destination = destination
        audioContextInstances.push(this)
      }
      createOscillator() {
        const osc = new FakeOscillatorNode()
        createdOscillators.push(osc)
        return osc
      }
      createGain() {
        const gain = new FakeGainNode()
        createdGains.push(gain)
        return gain
      }
      async resume() {
        resumedCount++
        this.state = 'running'
      }
    }

    globalThis.window = {
      AudioContext: FakeAudioContext,
    }

    Object.defineProperty(globalThis, 'navigator', {
      value: {
        vibrate: vi.fn(),
      },
      configurable: true,
      writable: true,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('the tone behind every cue', () => {
    it('does nothing when enabled is false', () => {
      playTimerWarning(false)
      expect(audioContextInstances.length).toBe(0)
      expect(createdOscillators.length).toBe(0)
    })

    it('plays one audible tone that is started, stopped later, and routed to the speakers', () => {
      playTimerWarning(true)
      expect(audioContextInstances.length).toBe(1)
      expect(createdOscillators.length).toBe(1)

      const osc = createdOscillators[0]
      const gain = createdGains[0]
      expect(osc.frequency.value).toBe(660)
      expect(osc.connectedTo).toBe(gain)
      expect(gain.connectedTo).toBe(destination)
      expect(osc.startedAt).toBeGreaterThanOrEqual(100)
      expect(osc.stoppedAt).toBeGreaterThan(osc.startedAt)
    })

    it('shapes the tone with a sine wave and a short attack and release envelope', () => {
      playTimerWarning(true)
      const osc = createdOscillators[0]
      const gain = createdGains[0]
      expect(osc.type).toBe('sine')
      expect(gain.gain.setValueAtTime).toHaveBeenCalledWith(0.001, 100)
      const ramps = gain.gain.exponentialRampToValueAtTime.mock.calls
      expect(ramps).toHaveLength(2)
      expect(ramps[0][0]).toBeGreaterThan(0.001)
      expect(ramps[1][0]).toBeLessThan(ramps[0][0])
      expect(ramps[0][1]).toBeGreaterThan(100)
      expect(ramps[1][1]).toBeGreaterThan(ramps[0][1])
      expect(ramps[1][1]).toBeLessThanOrEqual(osc.stoppedAt)
      expect(osc.stoppedAt).toBeCloseTo(100.15)
    })

    it('falls back to the webkit-prefixed AudioContext where that is all the browser has', () => {
      globalThis.window = { webkitAudioContext: globalThis.window.AudioContext }
      playTimerWarning(true)
      expect(audioContextInstances).toHaveLength(1)
      expect(createdOscillators).toHaveLength(1)
    })

    it('stays silent where the browser has no AudioContext at all', () => {
      globalThis.window = {}
      expect(() => playTimerWarning(true)).not.toThrow()
      expect(createdOscillators).toHaveLength(0)
    })

    it('stays silent where there is no window', () => {
      delete globalThis.window
      expect(() => playTimerWarning(true)).not.toThrow()
      expect(createdOscillators).toHaveLength(0)
    })

    it('still plays the tone when resuming a suspended context is refused', () => {
      const Fake = globalThis.window.AudioContext
      globalThis.window.AudioContext = class extends Fake {
        async resume() { throw new Error('resume refused') }
      }
      playTimerWarning(true)
      expect(createdOscillators).toHaveLength(1)
    })

    it('delays a later tone of a multi-tone cue by its offset', () => {
      playTimerComplete(true)
      const starts = createdOscillators.map(o => o.startedAt)
      expect(starts).toEqual([100, 100.25, 100.5])
    })

    it('resumes the context a browser creates suspended under its autoplay policy', () => {
      playTimerWarning(true)
      expect(resumedCount).toBe(1)
    })

    it('resumes a context once, not on every cue, while the browser keeps it running', () => {
      playTimerWarning(true)
      playTimerWarning(true)
      playTimerWarning(true)
      expect(resumedCount).toBe(1)
    })

    it('resumes the context again when the browser suspends it later, as iOS does after backgrounding', () => {
      playTimerWarning(true)
      const resumedFirst = resumedCount
      audioContextInstances[0].state = 'suspended'

      playTimerWarning(true)
      expect(resumedCount).toBe(resumedFirst + 1)
    })

    it('swallows errors gracefully when AudioContext fails or throws', () => {
      globalThis.window.AudioContext = class {
        constructor() {
          throw new Error('Audio disabled by policy')
        }
      }
      expect(() => playTimerWarning(true)).not.toThrow()
    })
  })

  describe('vibrate', () => {
    it('dispatches pattern to navigator.vibrate', () => {
      vibrate([200, 100, 200])
      expect(navigator.vibrate).toHaveBeenCalledWith([200, 100, 200])
    })

    it('swallows errors when navigator.vibrate is missing or throws', () => {
      Object.defineProperty(globalThis, 'navigator', {
        value: {},
        configurable: true,
        writable: true,
      })
      expect(() => vibrate(100)).not.toThrow()
    })

    it('swallows an error when the browser refuses the vibration', () => {
      Object.defineProperty(globalThis, 'navigator', {
        value: { vibrate: () => { throw new Error('vibration refused') } },
        configurable: true,
        writable: true,
      })
      expect(() => vibrate(100)).not.toThrow()
    })
  })

  describe('semantic audio & haptic cue helpers', () => {
    it('playSetComplete plays one short tone and a haptic pulse', () => {
      playSetComplete(true)
      expect(createdOscillators.length).toBe(1)
      expect(createdOscillators[0].frequency.value).toBe(1040)
      expect(createdOscillators[0].stoppedAt).toBeCloseTo(100.17)
      expect(navigator.vibrate).toHaveBeenCalledWith(30)
    })

    it('a cue is silent when sound is off', () => {
      for (const cue of [playSetComplete, playTimerWarning, playTimerComplete, playWorkoutComplete]) cue(false)
      expect(createdOscillators.length).toBe(0)
    })

    it('playTimerWarning plays a single tone', () => {
      playTimerWarning(true)
      expect(createdOscillators.length).toBe(1)
    })

    it('playTimerComplete is a multi-tone alert with a vibration pattern', () => {
      playTimerComplete(true)
      expect(createdOscillators.map(o => o.frequency.value)).toEqual([880, 880, 1320])
      expect(navigator.vibrate).toHaveBeenCalledWith([200, 100, 200])
    })

    it('playWorkoutComplete plays a rising fanfare', () => {
      playWorkoutComplete(true)
      const pitches = createdOscillators.map(o => o.frequency.value)
      expect(pitches).toEqual([880, 1100, 1320])
      const starts = createdOscillators.map(o => o.startedAt)
      expect(starts[1] - starts[0]).toBeCloseTo(0.18)
      expect(starts[2] - starts[0]).toBeCloseTo(0.36)
    })
  })
})
