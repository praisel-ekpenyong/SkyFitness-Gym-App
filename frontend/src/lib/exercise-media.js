import { IMG_BASE, GIF_BASE } from './env.js'
import { CDN_IMG_BASE, CDN_GIF_BASE } from './media-cdn.js'

/** @typedef {import('./types.js').CustomExercise} CustomExercise */

/**
 * @param {CustomExercise | null | undefined} ex
 * @returns {string}
 */
export const imgSrc = ex => (ex?.img ? IMG_BASE + ex.img : '')
/**
 * @param {CustomExercise | null | undefined} ex
 * @returns {string}
 */
export const gifSrc = ex => (ex?.gif ? GIF_BASE + ex.gif : '')
/**
 * @param {CustomExercise | null | undefined} ex
 * @returns {string}
 */
const cdnImgSrc = ex => (ex?.img ? CDN_IMG_BASE + ex.img : '')
/**
 * @param {CustomExercise | null | undefined} ex
 * @returns {string}
 */
const cdnGifSrc = ex => (ex?.gif ? CDN_GIF_BASE + ex.gif : '')

/**
 * @param {CustomExercise | null | undefined} ex
 * @param {{ playing?: boolean, fallback?: boolean }} [options]
 * @returns {string}
 */
export const mediaSrc = (ex, { playing = false, fallback = false } = {}) => {
  if (playing) {
    return fallback ? cdnGifSrc(ex) : gifSrc(ex)
  }
  return fallback ? cdnImgSrc(ex) : imgSrc(ex)
}
