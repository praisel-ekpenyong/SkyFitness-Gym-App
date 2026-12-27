import { useUI } from './useUI.ts'
import { playSetComplete, playWorkoutComplete } from '../platform/sound.ts'
import { keepHold, keptHold } from '../platform/storage.ts'
import { t } from '../lib/i18n.ts'
import { findHoldRow } from '../lib/active-sets.ts'
import type { ActiveCommand } from '../lib/active-workout.ts'
import type { Effect } from '../lib/active-act.ts'
import type { Profile } from '../lib/types.ts'

const NEEDS_SENDER = new Set(['hold:start', 'open-finish'])
const NOTICE = { cardio: () => t('Cardio logged'), timed: () => t('Hold logged') }

const noSender = (type: string) => new Error(type === 'hold:start' ? 'A hold needs a sender for its completeHold' : `${type} needs a sender so the view can open the Workout complete sheet`)

type Send = (command: ActiveCommand) => unknown
type HoldStart = Extract<Effect, { type: 'hold:start' }>

function startHold({ sec, label, ref }: HoldStart, send: Send, soundOn: () => boolean) {
  useUI.getState().startWork(sec, label, elapsed => send({ type: 'completeHold', ref, elapsed }), soundOn)
  const { work } = useUI.getState()
  if (work) keepHold({ endsAt: work.endsAt, total: work.total, label, ref })
}

export function runEffects(effects: Effect[], getS: () => Profile, send?: Send): void {
  const missing = send ? undefined : effects.find(e => NEEDS_SENDER.has(e.type))
  if (missing) throw noSender(missing.type)
  const ui = useUI.getState()
  const S = getS()
  const soundOn = () => getS().sound
  for (const e of effects) {
    if (e.type === 'rest:start') ui.startRest(e.sec && e.sec > 0 ? e.sec : S.restSec, soundOn)
    else if (e.type === 'rest:stop') ui.stopRest()
    else if (e.type === 'hold:start') {
      if (!send) throw noSender(e.type)
      startHold(e, send, soundOn)
    } else if (e.type === 'hold:stop') ui.stopWork()
    else if (e.type === 'sound:set') {
      playSetComplete(S.sound)
      ui.clearRestOver()
    }
    else if (e.type === 'sound:finish') playWorkoutComplete(S.sound)
    else if (e.type === 'notice' && NOTICE[e.notice]) ui.toastSaved(NOTICE[e.notice]())
  }
}

const HOLD_STALE_MS = 60 * 60 * 1000

export function resumeHold(getS: () => Profile, send: Send): void {
  const hold = keptHold()
  if (!hold) return
  const { endsAt, total, label, ref } = hold
  const finish = (elapsed: number) => send({ type: 'completeHold', ref, elapsed })
  const late = Date.now() - endsAt
  if (late < 0 && findHoldRow(getS().active, ref)) {
    useUI.getState().startWork(total, label, finish, () => getS().sound, endsAt)
    keepHold(hold)
    return
  }
  keepHold(null)
  if (late >= 0 && late < HOLD_STALE_MS) finish(total)
}
