import { describe, expect, it } from 'vitest'
import {
  POLICY_DESC,
  POLICY_NAME,
  prescriptionIcon,
  prescriptionStyle,
  progressionPresentation
} from './prescription-presentation.js'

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

  it('accepts prescription objects', () => {
    expect(prescriptionIcon({ kind: 'up' })).toBe('arrowUp')
    expect(prescriptionIcon({ kind: 'deload' })).toBe('info')
    expect(prescriptionIcon({ kind: 'down' })).toBe('arrowDown')
    expect(prescriptionIcon({ kind: 'hold' })).toBe('check')
    expect(prescriptionIcon({ kind: 'hold', policy: 'double', reps: 10 })).toBe('target')
    expect(prescriptionIcon({ kind: 'first' })).toBe('target')
    expect(prescriptionIcon({ kind: 'off' })).toBe('check')
  })

  it('returns lightbulb for non-directional prescriptions when workoutView is true', () => {
    expect(prescriptionIcon('up', { workoutView: true })).toBe('arrowUp')
    expect(prescriptionIcon('deload', { workoutView: true })).toBe('info')
    expect(prescriptionIcon('down', { workoutView: true })).toBe('arrowDown')
    expect(prescriptionIcon('hold', { workoutView: true })).toBe('lightbulb')
    expect(prescriptionIcon('first', { workoutView: true })).toBe('lightbulb')
    expect(prescriptionIcon('off', { workoutView: true })).toBe('lightbulb')
    expect(prescriptionIcon({ kind: 'up' }, { workoutView: true })).toBe('arrowUp')
    expect(prescriptionIcon({ kind: 'deload' }, { workoutView: true })).toBe('info')
    expect(prescriptionIcon({ kind: 'down' }, { workoutView: true })).toBe('arrowDown')
    expect(prescriptionIcon({ kind: 'hold' }, { workoutView: true })).toBe('lightbulb')
    expect(prescriptionIcon({ kind: 'first' }, { workoutView: true })).toBe('lightbulb')
    expect(prescriptionIcon({ kind: 'off' }, { workoutView: true })).toBe('lightbulb')
  })
})

describe('prescriptionStyle', () => {
  it('returns "up" for up kind strings and objects', () => {
    expect(prescriptionStyle('up')).toBe('up')
    expect(prescriptionStyle({ kind: 'up' })).toBe('up')
  })

  it('returns empty string for non-up kinds and objects', () => {
    expect(prescriptionStyle('deload')).toBe('')
    expect(prescriptionStyle('down')).toBe('')
    expect(prescriptionStyle('hold')).toBe('')
    expect(prescriptionStyle('first')).toBe('')
    expect(prescriptionStyle('off')).toBe('')
    expect(prescriptionStyle({ kind: 'deload' })).toBe('')
    expect(prescriptionStyle({ kind: 'down' })).toBe('')
    expect(prescriptionStyle({ kind: 'hold' })).toBe('')
    expect(prescriptionStyle(null)).toBe('')
    expect(prescriptionStyle(undefined)).toBe('')
  })
})

describe('POLICY_NAME and POLICY_DESC', () => {
  it('name and describe every progression policy', () => {
    for (const p of ['off', 'linear', 'greyskull', 'double', 'time']) {
      expect(POLICY_NAME[p]).toBeTruthy()
      expect(POLICY_DESC[p]).toBeTruthy()
    }
    expect(POLICY_NAME.linear).toBe('Linear progression')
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

  it('shows a deload as info and a drop as a down arrow', () => {
    expect(progressionPresentation({ exName: 'a', policy: 'linear', kind: 'deload', text: 'x' }).iconName).toBe('info')
    expect(progressionPresentation({ exName: 'a', policy: 'double', kind: 'down', text: 'x' }).iconName).toBe('arrowDown')
  })
})
