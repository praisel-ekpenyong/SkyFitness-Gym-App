import { describe, expect, it } from 'vitest'
import { gifSrc, imgSrc, mediaSrc } from './exercise-media.js'
import { CDN_IMG_BASE, CDN_GIF_BASE } from './media-cdn.js'

describe('exercise media sources', () => {
  const sampleEx = { id: '0001', img: '0001-2gPfomN.jpg', gif: '0001-2gPfomN.gif' }

  const DATASET = 'https://cdn.jsdelivr.net/gh/hasaneyldrm/exercises-dataset@'
  const commit = CDN_IMG_BASE.slice(DATASET.length, -'/images/'.length)

  it('pins both CDN bases to the same full dataset commit', () => {
    expect(commit).toMatch(/^[0-9a-f]{40}$/)
    expect(CDN_IMG_BASE).toBe(`${DATASET}${commit}/images/`)
    expect(CDN_GIF_BASE).toBe(`${DATASET}${commit}/videos/`)
  })

  it('resolves local static media paths by default', () => {
    expect(imgSrc(sampleEx)).toBe('media/images/0001-2gPfomN.jpg')
    expect(gifSrc(sampleEx)).toBe('media/videos/0001-2gPfomN.gif')
  })

  it('resolves combined media URLs with mediaSrc, falling back to the pinned jsDelivr CDN', () => {
    expect(mediaSrc(sampleEx, { playing: false, fallback: false })).toBe('media/images/0001-2gPfomN.jpg')
    expect(mediaSrc(sampleEx, { playing: true, fallback: false })).toBe('media/videos/0001-2gPfomN.gif')
    expect(mediaSrc(sampleEx, { playing: false, fallback: true })).toBe(
      `https://cdn.jsdelivr.net/gh/hasaneyldrm/exercises-dataset@${commit}/images/0001-2gPfomN.jpg`
    )
    expect(mediaSrc(sampleEx, { playing: true, fallback: true })).toBe(
      `https://cdn.jsdelivr.net/gh/hasaneyldrm/exercises-dataset@${commit}/videos/0001-2gPfomN.gif`
    )
  })

  it('defaults to the still local image when no playback options are given', () => {
    expect(mediaSrc(sampleEx)).toBe('media/images/0001-2gPfomN.jpg')
    expect(mediaSrc(sampleEx, {})).toBe('media/images/0001-2gPfomN.jpg')
    expect(mediaSrc(sampleEx, { playing: true })).toBe('media/videos/0001-2gPfomN.gif')
    expect(mediaSrc(sampleEx, { fallback: true })).toBe(
      `https://cdn.jsdelivr.net/gh/hasaneyldrm/exercises-dataset@${commit}/images/0001-2gPfomN.jpg`
    )
  })

  it('handles empty or missing media properties safely', () => {
    expect(imgSrc(null)).toBe('')
    expect(imgSrc({})).toBe('')
    expect(gifSrc(null)).toBe('')
    expect(gifSrc({})).toBe('')
    expect(mediaSrc(null)).toBe('')
    expect(mediaSrc({})).toBe('')
    expect(mediaSrc(null, { fallback: true })).toBe('')
    expect(mediaSrc(null, { playing: true, fallback: true })).toBe('')
    expect(imgSrc({ img: '' })).toBe('')
    expect(gifSrc({ gif: '' })).toBe('')
  })
})
