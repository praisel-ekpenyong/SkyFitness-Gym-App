import { exercisePicker } from './exercise-picker.tsx'
import { exConfigSheet } from './exercise-config.tsx'
import type { CustomExercise, Target } from '../lib/types.ts'
import type { RoutinePolicy } from '../lib/progression.ts'

interface ReplaceFlowOptions {
  seed: (ex: CustomExercise) => Partial<Target>
  commit: (ex: CustomExercise, target: Target) => void
  routine?: RoutinePolicy | null
  actionLabel?: string
}

export function replaceFlow({ seed, commit, routine, actionLabel }: ReplaceFlowOptions) {
  const picker = exercisePicker(newEx => {
    if (!newEx) return
    exConfigSheet(newEx, {
      onSave: (target: Target) => {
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
