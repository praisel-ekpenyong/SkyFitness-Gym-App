// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { dropLatestMark, openLatestVersion } from './latest-version.ts'

describe('asking for the newest version', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    history.replaceState(null, '', '/')
  })

  it('opens the same screen under a new address each time, so a second tap loads again and Back does not return to the old one', () => {
    const replace = vi.spyOn(location, 'replace').mockImplementation(() => {})
    vi.spyOn(Date, 'now').mockReturnValueOnce(1).mockReturnValueOnce(2)
    history.replaceState(null, '', '/#/plan')

    openLatestVersion()
    openLatestVersion()

    expect(replace.mock.calls).toEqual([['?latest=1#/plan'], ['?latest=2#/plan']])
  })

  it('removes the mark once the page is open, so a later reload has the time limit again', () => {
    history.replaceState({ sheet: 1 }, '', '/?latest=1#/plan')

    dropLatestMark()

    expect(location.search + location.hash).toBe('#/plan')
    expect(history.state).toEqual({ sheet: 1 })
  })
})
