// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { browserToInstallFrom, canPromptInstall, keepInstallPrompt, phoneBrowser, promptInstall } from './install.ts'
import { ANDROID, CHROME_IOS, DESKTOP, IPAD, SAFARI, browseWith } from '../test/phone-browser.js'

afterEach(() => { vi.unstubAllGlobals() })

describe('phoneBrowser', () => {
  it.each([
    ['Safari on an iPhone', SAFARI, 5, 'safari'],
    ['Chrome on an iPhone', CHROME_IOS, 5, 'iphone'],
    ['an iPad that calls itself a Mac', IPAD, 5, 'safari'],
    ['a Mac', IPAD, 0, null],
    ['Chrome on Android', ANDROID, 5, 'android'],
    ['a Linux desktop', DESKTOP, 0, null],
  ])('reads %s', (_name, userAgent, touch, expected) => {
    browseWith(userAgent, { touch })
    expect(phoneBrowser()).toBe(expected)
  })

  it('has nothing to install from once Sky is on the Home Screen', () => {
    browseWith(SAFARI)
    expect(browserToInstallFrom()).toBe('safari')
    browseWith(SAFARI, { installed: true })
    expect(browserToInstallFrom()).toBeNull()
  })
})

describe('the browser install prompt', () => {
  const offer = () => {
    const ev = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: vi.fn(async () => ({ outcome: 'accepted' })) })
    window.dispatchEvent(ev)
    return ev
  }

  it('is kept on Android, and used once', async () => {
    keepInstallPrompt()
    browseWith(DESKTOP, { touch: 0 })
    expect(offer().defaultPrevented).toBe(false)
    expect(canPromptInstall()).toBe(false)

    browseWith(ANDROID)
    const kept = offer()
    expect(kept.defaultPrevented).toBe(true)
    expect(canPromptInstall()).toBe(true)
    await promptInstall()
    await promptInstall()
    expect(kept.prompt).toHaveBeenCalledOnce()
    expect(canPromptInstall()).toBe(false)

    offer()
    window.dispatchEvent(new Event('appinstalled'))
    expect(canPromptInstall()).toBe(false)
  })
})
