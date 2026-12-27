// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { reportImportFailure } from './refusal.ts'
import { useUI } from '../store/useUI.ts'

beforeEach(() => { useUI.setState({ toastMsg: '' }) })

describe('reportImportFailure', () => {
  it('gives the reason an Error carries', () => {
    reportImportFailure(new Error('boom'), 'not a plan')
    expect(useUI.getState().toastMsg).toBe('Import failed: boom')
    expect(useUI.getState().toastStays, 'it waits for the lifter to close it').toBe(true)
  })

  it('gives a thrown value that is not an Error as text', () => {
    reportImportFailure('disk unplugged', 'not a plan')
    expect(useUI.getState().toastMsg).toBe('Import failed: disk unplugged')
  })
})
