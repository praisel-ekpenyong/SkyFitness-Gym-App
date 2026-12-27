import { useRef, useState } from 'react'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { catalogueOfProfile } from '../lib/catalogue.ts'
import { sentenceCase } from '../lib/format.ts'
import * as catalogueWrites from '../lib/catalogue-writes.ts'
import { t } from '../lib/i18n.ts'
import { NAME_MAX } from '../lib/name-fit.ts'
import { Button, FieldError } from '../components/ui.tsx'
import { PICKABLE_MUSCLES, MUSCLES, muscleName, primaryMuscleOf, secondaryMusclesOf } from '../lib/muscles.ts'
import { confirmSheet } from './confirm.tsx'
import { reportRefusal } from '../components/refusal.ts'
import type { CustomExercise } from '../lib/types.ts'

interface CustomExFormProps {
  existing?: CustomExercise | null
  prefill?: string
  onDone?: (ex: CustomExercise) => void
  onDeleted?: () => void
  close: () => void
}

export function CustomExForm({ existing, prefill, onDone, onDeleted, close }: CustomExFormProps) {
  const [name, setName] = useState(existing ? existing.name : (prefill || ''))
  const [initialPick] = useState(() => ({
    primary: existing ? (primaryMuscleOf(existing) || '') : '',
    secondaries: existing ? (secondaryMusclesOf(existing) || []) : [],
  }))
  const [{ primary, secondaries }, setPick] = useState(initialPick)
  const [desc, setDesc] = useState(existing ? (existing.desc || '') : '')

  const [problem, setProblem] = useState<{ field: 'name' | 'muscle', text: string } | null>(null)
  const nameBox = useRef<HTMLInputElement>(null)
  const muscles = useRef<HTMLDivElement>(null)

  const refuse = (field: 'name' | 'muscle', text: string) => {
    setProblem({ field, text })
    const box = field === 'name' ? nameBox.current : muscles.current?.querySelector('button')
    box?.focus()
  }

  const selectPrimary = (m: string) => {
    if (problem?.field === 'muscle') setProblem(null)
    setPick(prev => ({ primary: m, secondaries: m === 'cardio' ? [] : prev.secondaries.filter(s => s !== m) }))
  }

  const toggleSecondary = (m: string) => {
    if (!primary || m === primary || primary === 'cardio') return
    setPick(prev => ({ ...prev, secondaries: prev.secondaries.includes(m) ? prev.secondaries.filter(s => s !== m) : [...prev.secondaries, m] }))
  }

  const save = () => {
    const trimmedName = name.trim()
    if (!trimmedName) { refuse('name', t('Give it a name')); return }
    if (!primary) { refuse('muscle', t('Pick a primary muscle')); return }
    const dup = catalogueOfProfile(useStore.getState().S).all().find(e => e.name.toLowerCase() === trimmedName.toLowerCase() && e.id !== (existing || {}).id)
    if (dup) { refuse('name', t('“{0}” already exists', dup.name)); return }
    const trimmedDesc = desc.trim().slice(0, 1000)
    const finalSm = primary === 'cardio' ? [] : secondaries
    const pickChanged = primary !== initialPick.primary
      || finalSm.length !== initialPick.secondaries.length
      || finalSm.some(m => !initialPick.secondaries.includes(m))
    const picked = existing && !pickChanged ? { tg: existing.tg, sm: existing.sm } : { tg: primary, sm: finalSm }
    const res = reportRefusal(useStore.getState().actProfile({ type: 'saveCustomExercise', id: existing ? existing.id : null, name: trimmedName, ...picked, desc: trimmedDesc }))
    if (!res.ok) return
    close()
    if (!existing) useUI.getState().toastSaved(t('“{0}” created', trimmedName))
    if (onDone) onDone(catalogueOfProfile(useStore.getState().S).getOrUnknown(res.id))
  }

  return <>
    <h3>{existing ? t('Edit custom exercise') : t('Create your own exercise')}</h3>
    <div className="sheet-sub">{t('Name it and pick its main and helping muscles. It works like any other exercise but has no animation.')}</div>
    <input className="input" autoComplete="off" autoCapitalize="words" enterKeyHint="done" placeholder={t('Exercise name')} aria-label={t('Exercise name')} maxLength={NAME_MAX} value={name}
      ref={nameBox} aria-invalid={problem?.field === 'name'} aria-describedby="exercise-name-error"
      onChange={e => { setName(e.target.value); if (problem?.field === 'name') setProblem(null) }} />
    <FieldError id="exercise-name-error">{problem?.field === 'name' && problem.text}</FieldError>

    <div className="field-l">{t('Primary muscle')}</div>
    <FieldError>{problem?.field === 'muscle' && problem.text}</FieldError>
    <div className="chips" ref={muscles}>
      {PICKABLE_MUSCLES.map(m => (
        <button
          key={m}
          className={'chip nocap' + (primary === m ? ' on' : '')}
          aria-pressed={primary === m}
          onClick={() => selectPrimary(m)}
        >
          {sentenceCase(muscleName(m))}
        </button>
      ))}
    </div>

    {primary === 'cardio' ? (
      <div className="small dim dim-note">
        {t('Cardio exercises log time and speed instead of weight × reps.')}
      </div>
    ) : primary ? (
      <>
        <div className="field-l">{t('Secondary muscles (optional)')}</div>
        <div className="chips">
          {MUSCLES.filter(m => m !== primary).map(m => {
            const on = secondaries.includes(m)
            return (
              <button
                key={m}
                className={'chip nocap' + (on ? ' on' : '')}
                aria-pressed={on}
                onClick={() => toggleSecondary(m)}
              >
                {sentenceCase(muscleName(m))}
              </button>
            )
          })}
        </div>
      </>
    ) : null}

    <div className="gap12" />
    <textarea className="input" rows={4} maxLength={1000} aria-label={t('Description')} placeholder={t('Description (optional), such as setup and cues')}
      value={desc} onChange={e => setDesc(e.target.value)} />
    <div className="gap16" />
    <Button variant="primary" onClick={save}>{existing ? t('Save') : t('Create exercise')}</Button>
    {existing && <><div className="gap8" /><Button variant="danger" icon="trash" onClick={() => { close(); deleteCustomEx(existing, onDeleted) }}>{t('Delete')}</Button></>}
  </>
}
export const customExSheet = (existing: CustomExercise | null | undefined, onDone?: (ex: CustomExercise) => void, prefill?: string, onDeleted?: () => void) => useUI.getState().openSheet(close => <CustomExForm existing={existing} prefill={prefill} onDone={onDone} onDeleted={onDeleted} close={close} />)
export function deleteCustomEx(ex: CustomExercise, afterDelete?: () => void) {
  if (catalogueWrites.isUsedByActiveWorkout(useStore.getState().S, ex.id)) { useUI.getState().toast(t('Finish your current workout first'), 'failed'); return }
  confirmSheet({
    title: t('Delete “{0}”?', ex.name),
    message: t('It will be removed from your routines. Already-logged workouts keep their sets.'),
    confirmText: t('Delete'), danger: true,
    onConfirm: () => {
      const res = useStore.getState().actProfile({ type: 'deleteCustomExercise', id: ex.id })
      if (!res.ok) { useUI.getState().toast(res.reason === 'active' ? t('Finish your current workout first') : t('That exercise no longer exists'), 'failed'); return }
      useUI.getState().toastSaved(t('Exercise deleted'))
      if (afterDelete) afterDelete()
    }
  })
}
