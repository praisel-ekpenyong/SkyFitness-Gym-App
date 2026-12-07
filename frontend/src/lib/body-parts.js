/**
 * The body parts the catalogue files exercises under (the `bodyPart` field), each
 * with a `heavy` flag. Heavy ones take the larger progression increment.
 * Renaming a body part (or a muscle slug) needs an alias plus a Profile
 * upgrade step, never a bare rename.
 * @type {Record<string, { heavy: boolean }>}
 */
export const BODY_PARTS = {
  neck: { heavy: false },
  shoulders: { heavy: false },
  chest: { heavy: false },
  back: { heavy: true },
  'upper arms': { heavy: false },
  'lower arms': { heavy: false },
  waist: { heavy: false },
  'upper legs': { heavy: true },
  'lower legs': { heavy: true },
  cardio: { heavy: false },
}
