import { exercisePicker } from './exercise-picker.jsx'
import { exConfigSheet } from './exercise-config.jsx'

/** @typedef {import('../lib/types.js').CustomExercise} CustomExercise */
/** @typedef {import('../lib/types.js').Routine} Routine */
/** @typedef {import('../lib/types.js').Target} Target */

/**
 * Options for `replaceFlow`.
 * @typedef {Object} ReplaceFlowOptions
 * @property {(ex: CustomExercise) => Partial<Target>} seed - The screen's seed for the picked exercise.
 * @property {(ex: CustomExercise, target: Target) => void} commit - The screen's commit for the saved Target.
 * @property {Routine} [routine] - The Routine the Entry belongs to, passed through to the config sheet.
 * @property {string} [actionLabel] - The config sheet's save action; Active says Replace.
 */

/**
 * The one Exercise replacement order: open the picker, seed the picked exercise,
 * configure it, close the picker on save, then hand the saved Target to the screen.
 *
 * The picker keeps its pick and closes only when the saved replacement closes it;
 * cancelling the config sheet leaves the picker open to choose again, and closing
 * the picker without a pick commits nothing.
 *
 * @param {ReplaceFlowOptions} options
 * @returns {{ id: string, close: () => void }} The picker's sheet handle.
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
