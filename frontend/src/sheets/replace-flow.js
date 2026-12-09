import { exercisePicker } from './exercise-picker.jsx'
import { exConfigSheet } from './exercise-config.jsx'

/** @typedef {import('../lib/types.js').CustomExercise} CustomExercise */
/** @typedef {import('../lib/types.js').Routine} Routine */
/** @typedef {import('../lib/types.js').Target} Target */

/**
 * @typedef {Object} ReplaceFlowOptions
 * @property {(ex: CustomExercise) => Partial<Target>} seed
 * @property {(ex: CustomExercise, target: Target) => void} commit
 * @property {Routine} [routine]
 * @property {string} [actionLabel]
 */

/**
 * @param {ReplaceFlowOptions} options
 * @returns {{ id: string, close: () => void }}
 */
export function replaceFlow({ seed, commit, routine, actionLabel }) {
  const picker = exercisePicker(newEx => {
    if (!newEx) return
    exConfigSheet(newEx, {
      /** @param {Target} target */
      onSave: target => {
        picker.close()
        commit(newEx, target)
      },
      routine,
      initial: seed(newEx),
      actionLabel,
    })
  })
  return picker
}
