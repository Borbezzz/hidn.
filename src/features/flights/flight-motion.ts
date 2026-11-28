import { flushSync } from 'react-dom'

const reducedMotion = '(prefers-reduced-motion: reduce)'
const settle = 'cubic-bezier(.22, 1, .36, 1)'
const running = new WeakMap<HTMLElement, Animation>()

export function flightMotionEnabled() {
  return typeof window !== 'undefined' && !window.matchMedia(reducedMotion).matches
}

function animate(element: HTMLElement, frames: Keyframe[], duration: number, delay = 0) {
  running.get(element)?.cancel()
  running.set(element, element.animate(frames, { duration, easing: settle, delay, fill: 'backwards' }))
}

export function transitionFlight(update: () => void, kind: 'screen' | 'review' = 'screen') {
  const stage = flightMotionEnabled() && document.querySelector<HTMLElement>('[data-flight-stage]')
  if (!stage || !stage.animate) {
    update()
    return
  }

  const composer = kind === 'review' ? stage.querySelector<HTMLElement>('[data-flight-composer]') : null
  const before = composer?.getBoundingClientRect()
  flushSync(update)

  if (composer && before) {
    running.get(composer)?.cancel()
    const after = composer.getBoundingClientRect()
    const x = before.x + before.width / 2 - after.x - after.width / 2
    const y = before.y + before.height / 2 - after.y - after.height / 2
    animate(composer, [
      { transform: `translate(${x}px, ${y}px) scale(${before.width / after.width}, ${before.height / after.height})`, offset: 0 },
      { transform: `translate(${x * .35}px, ${y * .35}px) scale(.93, .88)`, offset: .42 },
      { transform: 'none' },
    ], 360)
    const title = stage.querySelector<HTMLElement>('#flight-intake-heading')
    if (title) animate(title, [{ opacity: .55, translate: '0 5px' }, { opacity: 1, translate: '0 0' }], 240)
    const review = stage.querySelector<HTMLElement>('[data-flight-review]')
    if (review) animate(review, [{ opacity: 0, translate: '0 8px' }, { opacity: 1, translate: '0 0' }], 230, 80)
    return
  }

  animate(stage, [{ opacity: .35, translate: '0 7px' }, { opacity: 1, translate: '0 0' }], 245)
}
