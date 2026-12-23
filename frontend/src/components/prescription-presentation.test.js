import { describe, expect, it } from 'vitest'
import {
  POLICY_DESC,
  POLICY_NAME,
  prescriptionIcon,
  prescriptionStyle,
  progressClass,
  progressionPresentation
} from './prescription-presentation.ts'

describe('prescriptionIcon', () => {
  it('maps all prescription kinds to their expected icon names', () => {
    expect(prescriptionIcon('up')).toBe('arrowUp')
    expect(prescriptionIcon('deload')).toBe('info')
    expect(prescriptionIcon('down')).toBe('arrowDown')
    expect(prescriptionIcon('hold')).toBe('check')
    expect(prescriptionIcon('hold', { policy: 'double', reps: 10 })).toBe('target')
    expect(prescriptionIcon('first')).toBe('target')
    expect(prescriptionIcon('off')).toBe('check')
  })

  it('reads kind, policy and reps from a prescription object', () => {
    expect(prescriptionIcon({ kind: 'up' })).toBe('arrowUp')
    expect(prescriptionIcon({ kind: 'hold', policy: 'double', reps: 10 })).toBe('target')
    expect(prescriptionIcon({ kind: 'hold', policy: 'linear', reps: 10 })).toBe('check')
  })

  it('needs reps on a double-progression hold before it is a target', () => {
    expect(prescriptionIcon('hold', { policy: 'double' })).toBe('check')
    expect(prescriptionIcon('hold', { policy: 'double', reps: 0 })).toBe('target')
    expect(prescriptionIcon({ kind: 'hold', reps: 10 }, { policy: 'double' })).toBe('target')
    expect(prescriptionIcon('off', { policy: 'double', reps: 10 })).toBe('check')
    expect(prescriptionIcon(null)).toBe('check')
  })

  it('returns lightbulb for non-directional prescriptions when workoutView is true', () => {
    expect(prescriptionIcon('up', { workoutView: true })).toBe('arrowUp')
    expect(prescriptionIcon({ kind: 'down' }, { workoutView: true })).toBe('arrowDown')
    expect(prescriptionIcon('hold', { workoutView: true })).toBe('lightbulb')
    expect(prescriptionIcon({ kind: 'first' }, { workoutView: true })).toBe('lightbulb')
    expect(prescriptionIcon('off', { workoutView: true })).toBe('lightbulb')
  })
})

describe('prescriptionStyle', () => {
  it('returns "up" for up kind strings and objects', () => {
    expect(prescriptionStyle('up')).toBe('progress')
    expect(prescriptionStyle({ kind: 'up' })).toBe('progress')
  })

  it('returns empty string for non-up kinds and objects', () => {
    expect(prescriptionStyle('deload')).toBe('plain')
    expect(prescriptionStyle('down')).toBe('plain')
    expect(prescriptionStyle('hold')).toBe('plain')
    expect(prescriptionStyle('first')).toBe('plain')
    expect(prescriptionStyle('off')).toBe('plain')
    expect(prescriptionStyle({ kind: 'deload' })).toBe('plain')
    expect(prescriptionStyle({ kind: 'down' })).toBe('plain')
    expect(prescriptionStyle({ kind: 'hold' })).toBe('plain')
    expect(prescriptionStyle(null)).toBe('plain')
    expect(prescriptionStyle(undefined)).toBe('plain')
  })
})

describe('POLICY_NAME and POLICY_DESC', () => {
  it('give every progression policy its own name and description', () => {
    const policies = ['off', 'linear', 'greyskull', 'double', 'time']
    expect(new Set(policies.map(p => POLICY_NAME[p])).size).toBe(policies.length)
    expect(new Set(policies.map(p => POLICY_DESC[p])).size).toBe(policies.length)
  })

  it('keeps the linear and Greyskull names on their own policies', () => {
    expect(POLICY_NAME.linear).toBe('Linear progression')
    expect(POLICY_NAME.greyskull).toBe('Greyskull LP')
  })
})

describe('progressionPresentation', () => {
  it('gives a linear load increase its arrow icon, policy name and aria label', () => {
    const item = { exName: 'Bench', policy: 'linear', kind: 'up', text: '60 kg → 62.5 kg (+2.5 kg)' }
    const p = progressionPresentation(item)
    expect(p.iconName).toBe('arrowUp')
    expect(p.policyName).toBe('Linear progression')
    expect(p.ariaLabel).toBe('Bench: Linear progression, 60 kg → 62.5 kg (+2.5 kg)')
  })

  it('shows a double-progression hold with reps as a target', () => {
    expect(progressionPresentation({ exName: 'Row', policy: 'double', kind: 'hold', reps: 10, text: 'x' }).iconName).toBe('target')
  })

  it('names an unknown policy by its own name in the aria label', () => {
    const p = progressionPresentation({ exName: 'Bench', policy: 'custom', kind: 'hold', text: 'x' })
    expect(p.policyName).toBe('custom')
    expect(p.ariaLabel).toBe('Bench: custom, x')
  })

  it('shows a deload as info and a drop as a down arrow', () => {
    expect(progressionPresentation({ exName: 'a', policy: 'linear', kind: 'deload', text: 'x' }).iconName).toBe('info')
    expect(progressionPresentation({ exName: 'a', policy: 'double', kind: 'down', text: 'x' }).iconName).toBe('arrowDown')
  })
})

describe('progressClass', () => {
  it('is the up class for a progress Prescription and empty otherwise', () => {
    expect(progressClass({ kind: 'up' })).toBe(' up')
    expect(progressClass('hold')).toBe('')
    expect(progressClass(null)).toBe('')
  })
})
