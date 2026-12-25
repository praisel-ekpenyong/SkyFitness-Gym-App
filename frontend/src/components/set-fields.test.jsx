// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { FitNumber } from './set-fields.tsx'
import { lineEm } from '../lib/name-fit.ts'

afterEach(cleanup)

describe('FitNumber', () => {
  it('leaves room for every digit the field shows', () => {
    const { container } = render(<FitNumber value={102.25}><i /></FitNumber>)
    expect(container.innerHTML).toContain(`--em: ${lineEm('102.25')}`)
  })
})
