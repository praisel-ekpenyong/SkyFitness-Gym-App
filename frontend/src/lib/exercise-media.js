import { IMG_BASE, GIF_BASE } from './env.js'
import { CDN_IMG_BASE, CDN_GIF_BASE } from './media-cdn.js'

/** @typedef {import('./types.js').CustomExercise} CustomExercise */

/**
 * Resolves the bundled still-image URL the cards show by default.
 * @param {CustomExercise | null | undefined} ex - Exercise with an `img` file name; nullish or imageless yields an empty string.
 * @returns {string} Local image path, or an empty string when there is nothing to show.
 */
export const imgSrc = ex => (ex?.img ? IMG_BASE + ex.img : '')
/**
 * Resolves the bundled clip URL played while a demo runs.
 * @param {CustomExercise | null | undefined} ex - Exercise with a `gif` file name; nullish or clipless yields an empty string.
 * @returns {string} Local clip path, or an empty string when there is nothing to play.
 */
export const gifSrc = ex => (ex?.gif ? GIF_BASE + ex.gif : '')
/**
 * Resolves the pinned CDN still-image URL used when the bundled file is missing.
 * @param {CustomExercise | null | undefined} ex - Exercise with an `img` file name; nullish or imageless yields an empty string.
 * @returns {string} CDN image URL, or an empty string when there is nothing to show.
 */
const cdnImgSrc = ex => (ex?.img ? CDN_IMG_BASE + ex.img : '')
/**
 * Resolves the pinned CDN clip URL used when the bundled file is missing.
 * @param {CustomExercise | null | undefined} ex - Exercise with a `gif` file name; nullish or clipless yields an empty string.
 * @returns {string} CDN clip URL, or an empty string when there is nothing to play.
 */
const cdnGifSrc = ex => (ex?.gif ? CDN_GIF_BASE + ex.gif : '')

/**
 * Picks the one media URL a card or demo should load for an exercise.
 * @param {CustomExercise | null | undefined} ex - Exercise with `img`/`gif` file names; nullish yields an empty string.
 * @param {{ playing?: boolean, fallback?: boolean }} [options]
 * @returns {string} Chosen URL, or an empty string when the exercise carries no matching file.
 */
export const mediaSrc = (ex, { playing = false, fallback = false } = {}) => {
  if (playing) {
    return fallback ? cdnGifSrc(ex) : gifSrc(ex)
  }
  return fallback ? cdnImgSrc(ex) : imgSrc(ex)
}
