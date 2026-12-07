/** The effort scales a Profile can log, with the input range of each. `zeroIsRating` says whether a 0 reads as a rating (RIR 0 is failure) or as not logged (RPE has no 0). */
export const EFFORT = {
  rir: { f: 'rir', hd: 'RIR', step: 0.5, min: 0, max: 10, zeroIsRating: true },
  rpe: { f: 'rpe', hd: 'RPE', step: 0.5, min: 6, max: 10, zeroIsRating: false }
}
