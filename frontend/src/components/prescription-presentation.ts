import { policyHasRepRange } from '../lib/progression.ts'
import type { ProgressionDescriptor } from '../lib/progression.ts'
import type { Prescription, PrescriptionKind, PrescriptionRecord, ProgressionPolicy } from '../lib/types.ts'
import type { IconName } from './Icon.tsx'

export const POLICY_NAME: Record<ProgressionPolicy, string> = {
  off: 'No automatic progression',
  linear: 'Linear progression',
  greyskull: 'Greyskull LP',
  double: 'Double progression',
  time: 'Add time'
}
export const POLICY_DESC: Record<ProgressionPolicy, string> = {
  off: 'Targets stay where you set them.',
  linear: 'Hit every rep in every set and the weight goes up. Miss reps too many times in a row and it drops.',
  greyskull: 'Two straight sets plus a final set taken to failure. Beat the target on that set and the weight goes up, or up twice as much if you double the reps. Miss once and it drops 10 %.',
  double: 'Work up through a rep range at the same weight. Reach the top of the range in every set and the weight goes up, reps back to the bottom. Fall below the bottom on your first set and it drops.',
  time: 'Hold every set for the full duration and the target goes up.'
}

const ARROW_ICON: Partial<Record<PrescriptionKind, IconName>> = { up: 'arrowUp', deload: 'info', down: 'arrowDown' }

export function prescriptionIcon(
  kindOrPrescription: PrescriptionKind | Prescription | PrescriptionRecord | string,
  options: { policy?: ProgressionPolicy, reps?: number, workoutView?: boolean } = {},
): IconName {
  const prescription: Partial<Prescription> | null = typeof kindOrPrescription === 'object' && kindOrPrescription ? kindOrPrescription : null
  const kind = prescription ? prescription.kind : kindOrPrescription
  const arrow = ARROW_ICON[kind as PrescriptionKind]
  if (arrow) return arrow
  if (options.workoutView) return 'lightbulb'
  const policy = options.policy ?? prescription?.policy
  const reps = options.reps ?? prescription?.reps
  const isDoubleTarget = kind === 'hold' && policyHasRepRange(policy as ProgressionPolicy) && reps != null
  return kind === 'first' || isDoubleTarget ? 'target' : 'check'
}

export function prescriptionStyle(kindOrPrescription: PrescriptionKind | Prescription | PrescriptionRecord | string | null | undefined): 'progress' | 'plain' {
  const kind = typeof kindOrPrescription === 'object' && kindOrPrescription !== null ? kindOrPrescription.kind : kindOrPrescription
  return kind === 'up' ? 'progress' : 'plain'
}

export function progressClass(kindOrPrescription: Parameters<typeof prescriptionStyle>[0]): ' up' | '' {
  return prescriptionStyle(kindOrPrescription) === 'progress' ? ' up' : ''
}

export function progressionPresentation(item: Pick<ProgressionDescriptor, 'exName' | 'policy' | 'kind' | 'reps' | 'text'>): { policyName: string, iconName: IconName, ariaLabel: string } {
  const policyName = POLICY_NAME[item.policy] || item.policy
  return {
    policyName,
    iconName: prescriptionIcon(item.kind, { policy: item.policy, reps: item.reps }),
    ariaLabel: `${item.exName}: ${policyName}, ${item.text}`
  }
}
