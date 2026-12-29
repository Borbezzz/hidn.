import { flushSync } from 'react-dom'

const reducedMotion = '(prefers-reduced-motion: reduce)'
const settle = 'cubic-bezier(.22, 1, .36, 1)'
const running = new WeakMap<HTMLElement, Animation>()

export function flightMotionEnabled() {
  return typeof window !== 'undefined' && !window.matchMedia(reducedMotion).matches
}

export function transitionFlight(update: () => void) {
  const stage = flightMotionEnabled() && document.querySelector<HTMLElement>('[data-flight-stage]')
  if (!stage || !stage.animate) {
    update()
    return
  }

  flushSync(update)
  running.get(stage)?.cancel()
  running.set(stage, stage.animate([{ opacity: .35, translate: '0 7px' }, { opacity: 1, translate: '0 0' }],
    { duration: 245, easing: settle, fill: 'backwards' }))
}
