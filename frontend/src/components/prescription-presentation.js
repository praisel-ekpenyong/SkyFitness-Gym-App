/**
 * How a Prescription and a progression policy are shown: icon names, style keys and interface
 * text. The progression engine in `lib/progression.js` judges; this module presents.
 */
import { policyHasRepRange } from '../lib/progression.js'

/** @typedef {import('../lib/types.js').ProgressionPolicy} ProgressionPolicy */
/** @typedef {import('../lib/types.js').PrescriptionKind} PrescriptionKind */
/** @typedef {import('../lib/types.js').Prescription} Prescription */
/** @typedef {import('../lib/types.js').PrescriptionRecord} PrescriptionRecord */

/** @type {Record<ProgressionPolicy, string>} */
export const POLICY_NAME = {
  off: 'No automatic progression',
  linear: 'Linear progression',
  greyskull: 'Greyskull LP',
  double: 'Double progression',
  time: 'Add time'
}
/** @type {Record<ProgressionPolicy, string>} */
export const POLICY_DESC = {
  off: 'Targets stay where you set them.',
  linear: 'Hit every rep in every set and the weight goes up. Repeated misses trigger a deload.',
  greyskull: 'Two straight sets plus a final set taken to failure. Beat the target on that set and the weight goes up — double if you double the reps. One failure resets 10 %.',
  double: 'Work up through a rep range at the same weight. Reach the top of the range in every set and the weight goes up, reps back to the bottom. Fall below the bottom on your first set and it drops.',
  time: 'Hold every set for the full duration and the target goes up.'
}

/** @type {Partial<Record<PrescriptionKind, string>>} */
const ARROW_ICON = { up: 'arrowUp', deload: 'info', down: 'arrowDown' }

/**
 * Maps a Prescription kind (up, down, deload, hold, first, off) to an icon name.
 *
 * @param {PrescriptionKind | Prescription | PrescriptionRecord | string} kindOrPrescription Prescription kind string or prescription object.
 * @param {{ policy?: ProgressionPolicy, reps?: number, workoutView?: boolean }} [options] Optional { policy, reps, workoutView }.
 * @returns {string} Icon identifier.
 */
export function prescriptionIcon(kindOrPrescription, options = {}) {
  const prescription = typeof kindOrPrescription === 'object' && kindOrPrescription ? /** @type {Partial<Prescription>} */ (kindOrPrescription) : null
  const kind = prescription ? prescription.kind : kindOrPrescription
  const arrow = ARROW_ICON[/** @type {PrescriptionKind} */ (kind)]
  if (arrow) return arrow
  if (options.workoutView) return 'lightbulb'
  const policy = options.policy ?? prescription?.policy
  const reps = options.reps ?? prescription?.reps
  const isDoubleTarget = kind === 'hold' && policyHasRepRange(/** @type {ProgressionPolicy} */ (policy)) && reps != null
  return kind === 'first' || isDoubleTarget ? 'target' : 'check'
}

/**
 * Maps a Prescription kind or object to its presentation key ('progress' or 'plain'). Components map the key to a class.
 *
 * @param {PrescriptionKind | Prescription | PrescriptionRecord | string | null | undefined} kindOrPrescription Prescription kind string or prescription object.
 * @returns {'progress' | 'plain'} Presentation key.
 */
export function prescriptionStyle(kindOrPrescription) {
  const kind = typeof kindOrPrescription === 'object' && kindOrPrescription !== null ? kindOrPrescription.kind : kindOrPrescription
  return kind === 'up' ? 'progress' : 'plain'
}

/**
 * The class suffix a progress line takes for a Prescription: ' up' for a progress one, '' otherwise.
 *
 * @param {Parameters<typeof prescriptionStyle>[0]} kindOrPrescription
 * @returns {' up' | ''}
 */
export function progressClass(kindOrPrescription) {
  return prescriptionStyle(kindOrPrescription) === 'progress' ? ' up' : ''
}

/**
 * The icon, policy name and aria label a session-summary progression row shows for a descriptor
 * from `evaluateWorkoutProgression`.
 *
 * @param {Pick<import('../lib/progression.js').ProgressionDescriptor, 'exName' | 'policy' | 'kind' | 'reps' | 'text'>} item
 * @returns {{ policyName: string, iconName: string, ariaLabel: string }}
 */
export function progressionPresentation(item) {
  const policyName = POLICY_NAME[item.policy] || item.policy
  return {
    policyName,
    iconName: prescriptionIcon(item.kind, { policy: item.policy, reps: item.reps }),
    ariaLabel: `${item.exName}: ${policyName}, ${item.text}`
  }
}
