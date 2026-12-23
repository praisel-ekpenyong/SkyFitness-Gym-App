import { useUI } from './useUI.js'
import { playSetComplete, playWorkoutComplete } from '../platform/sound.ts'
import { t } from '../lib/i18n.ts'

/** @typedef {import('../lib/active-workout.ts').ActiveCommand} ActiveCommand */
/** @typedef {import('../lib/active-act.ts').Effect} Effect */
/** @typedef {import('../lib/types.ts').Profile} Profile */

const NEEDS_SENDER = new Set(['hold:start', 'open-finish'])
const NOTICE = { cardio: () => t('Cardio logged'), timed: () => t('Hold logged') }

/** @param {string} type */
const noSender = type => new Error(type === 'hold:start' ? 'A hold needs a sender for its completeHold' : `${type} needs a sender so the view can open the Workout complete sheet`)

/**
 * @param {Effect[]} effects
 * @param {() => Profile} getS
 * @param {(command: ActiveCommand) => unknown} [send]
 */
export function runEffects(effects, getS, send) {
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
      ui.startWork(e.sec, e.label, elapsed => send({ type: 'completeHold', ref: e.ref, elapsed }), soundOn)
    } else if (e.type === 'hold:stop') ui.stopWork()
    else if (e.type === 'sound:set') playSetComplete(S.sound)
    else if (e.type === 'sound:finish') playWorkoutComplete(S.sound)
    else if (e.type === 'notice' && NOTICE[e.notice]) ui.toast(NOTICE[e.notice]())
  }
}
