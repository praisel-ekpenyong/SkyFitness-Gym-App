import { IMG_BASE, GIF_BASE } from './env.ts'
import { CDN_IMG_BASE, CDN_GIF_BASE } from './media-cdn.ts'

import type { CustomExercise } from './types.ts'

export type ExerciseArt = Pick<CustomExercise, 'img' | 'gif'>

export const imgSrc = (ex: ExerciseArt | null | undefined): string => (ex?.img ? IMG_BASE + ex.img : '')
export const gifSrc = (ex: ExerciseArt | null | undefined): string => (ex?.gif ? GIF_BASE + ex.gif : '')
const cdnImgSrc = (ex: ExerciseArt | null | undefined): string => (ex?.img ? CDN_IMG_BASE + ex.img : '')
const cdnGifSrc = (ex: ExerciseArt | null | undefined): string => (ex?.gif ? CDN_GIF_BASE + ex.gif : '')

export const mediaSrc = (ex: ExerciseArt | null | undefined, { playing = false, fallback = false }: { playing?: boolean; fallback?: boolean } = {}): string => {
  if (playing) {
    return fallback ? cdnGifSrc(ex) : gifSrc(ex)
  }
  return fallback ? cdnImgSrc(ex) : imgSrc(ex)
}
