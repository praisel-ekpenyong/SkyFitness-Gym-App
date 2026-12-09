import { useUI } from './useUI.js'
import { playSetComplete, playWorkoutComplete } from '../platform/sound.js'
import { t } from '../lib/i18n.js'

/** @typedef {import('../lib/active-workout.js').ActiveCommand} ActiveCommand */

const NEEDS_SENDER = new Set(['hold:start', 'open-finish'])
const NOTICE = { cardio: () => t('Cardio logged'), timed: () => t('Hold logged') }

/**
 * @param {Array<{type: string}>} effects
 * @param {() => Object} getS
 * @param {(command: ActiveCommand) => unknown} [send]
 */
export function runEffects(effects, getS, send) {
  const missing = send ? undefined : effects.find(e => NEEDS_SENDER.has(e.type))
  if (missing) throw new Error(missing.type === 'hold:start' ? 'A hold needs a sender for its completeHold' : `${missing.type} needs a sender so the view can open the Workout complete sheet`)
  const ui = useUI.getState()
  const S = getS()
  const soundOn = () => getS().sound
  for (const e of effects) {
    if (e.type === 'rest:start') ui.startRest(e.sec > 0 ? e.sec : S.restSec, soundOn)
    else if (e.type === 'rest:stop') ui.stopRest()
    else if (e.type === 'hold:start') ui.startWork(e.sec, e.label, elapsed => send({ type: 'completeHold', ref: e.ref, elapsed }), soundOn)
    else if (e.type === 'hold:stop') ui.stopWork()
    else if (e.type === 'sound:set') playSetComplete(S.sound)
    else if (e.type === 'sound:finish') playWorkoutComplete(S.sound)
    else if (e.type === 'notice' && NOTICE[e.notice]) ui.toast(NOTICE[e.notice]())
  }
}

export function stopTimers() {
  const ui = useUI.getState()
  ui.stopRest()
  ui.stopWork()
}
