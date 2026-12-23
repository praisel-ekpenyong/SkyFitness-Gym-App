// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { reportImportFailure } from './refusal.ts'
import { useUI } from '../store/useUI.ts'

beforeEach(() => { useUI.setState({ toastMsg: '' }) })

describe('reportImportFailure', () => {
  it('gives the reason an Error carries', () => {
    reportImportFailure(new Error('not a Sky backup'))
    expect(useUI.getState().toastMsg).toBe('Import failed: not a Sky backup')
  })

  it('gives a thrown value that is not an Error as text', () => {
    reportImportFailure('disk unplugged')
    expect(useUI.getState().toastMsg).toBe('Import failed: disk unplugged')
  })
})
