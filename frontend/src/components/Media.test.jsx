// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import Media, { Thumb } from './Media.jsx'
import { CDN_IMG_BASE, CDN_GIF_BASE } from '../lib/media-cdn.js'
import { useStore } from '../store/useStore.js'

const cdnImgSrc = ex => CDN_IMG_BASE + ex.img
const cdnGifSrc = ex => CDN_GIF_BASE + ex.gif

let container
let root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  if (container) container.remove()
  root = null
  container = null
})

describe('Thumb component', () => {
  it('renders an icon when ex has no img', async () => {
    await act(async () => {
      root.render(<Thumb ex={{ id: 'c1', name: 'Custom' }} />)
    })
    expect(container.querySelector('.thumb-x svg'), 'the no-image fallback must draw an icon, not just an empty box').toBeTruthy()
  })

  it('renders img with local path by default and falls back to CDN onError', async () => {
    const ex = { id: '0001', name: '3/4 sit-up', img: '0001-2gPfomN.jpg' }
    await act(async () => {
      root.render(<Thumb ex={ex} />)
    })
    const img = container.querySelector('img.thumb')
    expect(img).toBeTruthy()
    expect(img.getAttribute('src')).toBe('media/images/0001-2gPfomN.jpg')

    await act(async () => {
      img.dispatchEvent(new Event('error'))
    })
    expect(img.getAttribute('src')).toBe(cdnImgSrc(ex))
  })

  it('shows the dumbbell tile and no image when the fallback fails too', async () => {
    const ex = { id: '0001', name: '3/4 sit-up', img: '0001-2gPfomN.jpg' }
    await act(async () => {
      root.render(<Thumb ex={ex} />)
    })
    await act(async () => {
      container.querySelector('img.thumb').dispatchEvent(new Event('error'))
    })
    await act(async () => {
      container.querySelector('img.thumb').dispatchEvent(new Event('error'))
    })
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('.thumb.thumb-x')).toBeTruthy()
  })

  it('resets fallback state when ex prop changes', async () => {
    const ex1 = { id: '0001', name: '3/4 sit-up', img: '0001-2gPfomN.jpg' }
    const ex2 = { id: '0002', name: '45° side bend', img: '0002-3hQgomO.jpg' }

    await act(async () => {
      root.render(<Thumb ex={ex1} />)
    })
    const img = container.querySelector('img.thumb')
    await act(async () => {
      img.dispatchEvent(new Event('error'))
    })
    expect(img.getAttribute('src')).toBe(cdnImgSrc(ex1))

    await act(async () => {
      root.render(<Thumb ex={ex2} />)
    })
    expect(img.getAttribute('src')).toBe('media/images/0002-3hQgomO.jpg')
  })
})

describe('Media component', () => {
  it('returns null when ex has no gif', async () => {
    await act(async () => {
      root.render(<Media ex={{ id: 'c1', name: 'Custom' }} />)
    })
    expect(container.querySelector('.exmedia')).toBeNull()
  })

  it('renders playing GIF with local path and falls back to CDN onError', async () => {
    const ex = { id: '0001', name: '3/4 sit-up', img: '0001-2gPfomN.jpg', gif: '0001-2gPfomN.gif' }
    await act(async () => {
      root.render(<Media ex={ex} />)
    })
    const img = container.querySelector('.exmedia img')
    expect(img).toBeTruthy()
    expect(img.getAttribute('src')).toBe('media/videos/0001-2gPfomN.gif')

    await act(async () => {
      img.dispatchEvent(new Event('error'))
    })
    expect(img.getAttribute('src')).toBe(cdnGifSrc(ex))
  })

  it('keeps showing the CDN copy once it loads after the bundled file fails', async () => {
    const ex = { id: '0001', name: '3/4 sit-up', img: '0001-2gPfomN.jpg', gif: '0001-2gPfomN.gif' }
    await act(async () => {
      root.render(<Media ex={ex} />)
    })
    await act(async () => {
      container.querySelector('.exmedia img').dispatchEvent(new Event('error'))
    })
    await act(async () => {
      container.querySelector('.exmedia img').dispatchEvent(new Event('load'))
    })
    const img = container.querySelector('.exmedia img')
    expect(img.getAttribute('src')).toBe(cdnGifSrc(ex))
    expect(container.querySelector('.thumb-x')).toBeNull()
  })

  it('shows the dumbbell tile and no image or alt text when the fallback fails too', async () => {
    const ex = { id: '0001', name: '3/4 sit-up', img: '0001-2gPfomN.jpg', gif: '0001-2gPfomN.gif' }
    await act(async () => {
      root.render(<Media ex={ex} />)
    })
    await act(async () => {
      container.querySelector('.exmedia img').dispatchEvent(new Event('error'))
    })
    await act(async () => {
      container.querySelector('.exmedia img').dispatchEvent(new Event('error'))
    })
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('.exmedia .thumb-x')).toBeTruthy()
    expect(container.textContent).not.toContain(ex.name)
  })

  it('tracks GIF and still image failure states independently', async () => {
    const ex = { id: '0001', name: '3/4 sit-up', img: '0001-2gPfomN.jpg', gif: '0001-2gPfomN.gif' }
    await act(async () => {
      root.render(<Media ex={ex} />)
    })
    const mediaDiv = container.querySelector('.exmedia')
    const img = container.querySelector('.exmedia img')

    await act(async () => {
      img.dispatchEvent(new Event('error'))
    })
    expect(img.getAttribute('src')).toBe(cdnGifSrc(ex))

    await act(async () => {
      mediaDiv.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(img.getAttribute('src')).toBe('media/images/0001-2gPfomN.jpg')

    await act(async () => {
      img.dispatchEvent(new Event('error'))
    })
    expect(img.getAttribute('src')).toBe(cdnImgSrc(ex))
  })

  it('resets failure state when ex prop changes', async () => {
    const ex1 = { id: '0001', name: '3/4 sit-up', img: '0001-2gPfomN.jpg', gif: '0001-2gPfomN.gif' }
    const ex2 = { id: '0002', name: '45° side bend', img: '0002-3hQgomO.jpg', gif: '0002-3hQgomO.gif' }

    await act(async () => {
      root.render(<Media ex={ex1} />)
    })
    const img = container.querySelector('.exmedia img')
    await act(async () => {
      img.dispatchEvent(new Event('error'))
    })
    expect(img.getAttribute('src')).toBe(cdnGifSrc(ex1))

    await act(async () => {
      root.render(<Media ex={ex2} />)
    })
    expect(img.getAttribute('src')).toBe('media/videos/0002-3hQgomO.gif')
  })

  it('resets playing state to autoplay when ex prop changes', async () => {
    const ex1 = { id: '0001', name: '3/4 sit-up', img: '0001-2gPfomN.jpg', gif: '0001-2gPfomN.gif' }
    const ex2 = { id: '0002', name: '45° side bend', img: '0002-3hQgomO.jpg', gif: '0002-3hQgomO.gif' }

    await act(async () => {
      root.render(<Media ex={ex1} />)
    })
    const mediaDiv = container.querySelector('.exmedia')
    const img = container.querySelector('.exmedia img')

    await act(async () => {
      mediaDiv.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    expect(img.getAttribute('src')).toBe('media/images/0001-2gPfomN.jpg')

    await act(async () => {
      root.render(<Media ex={ex2} />)
    })
    expect(img.getAttribute('src')).toBe('media/videos/0002-3hQgomO.gif')
  })

  it('Expand/Minimize key press is not swallowed by the play wrapper', async () => {
    useStore.getState().update(s => { s.gifSize = 'full' })
    const ex = { id: '0001', name: '3/4 sit-up', img: '0001-2gPfomN.jpg', gif: '0001-2gPfomN.gif' }
    await act(async () => { root.render(<Media ex={ex} minimizable />) })
    const toggle = container.querySelector('button.giftoggle')
    const key = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    await act(async () => { toggle.dispatchEvent(key) })
    expect(key.defaultPrevented).toBe(false)
    expect(container.querySelector('.exmedia').getAttribute('aria-label')).toBe('tap to pause')
    await act(async () => { toggle.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
    expect(container.querySelector('.exmedia').classList.contains('mini')).toBe(true)
  })
})
