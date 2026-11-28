import { useEffect, useId, useState, type CSSProperties } from 'react'
import styles from './departure-board.module.css'

export const departureBoardDuration = 3200

const tickMs = 75
const scramble = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
const settledTick = 29

export function DepartureBoard({ origin, destination, legLabel }: {
  origin: string
  destination: string
  legLabel?: string
}) {
  const heading = useId()
  const [tick, setTick] = useState(0)
  const stops = [origin, destination].filter(Boolean)
  const route = stops.length ? stops : ['Flight results']
  const rows = route.map((place) => Array.from(place.trim().toLocaleUpperCase('en-GB')))
  const slots = Math.max(26, ...rows.map((letters) => letters.length))

  useEffect(() => {
    const start = performance.now()
    const timer = window.setInterval(() => {
      const elapsed = Math.floor((performance.now() - start) / tickMs)
      setTick(Math.min(elapsed, settledTick))
      if (elapsed >= settledTick) window.clearInterval(timer)
    }, tickMs)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <section className={styles.stage} aria-labelledby={heading}>
      <div className={styles.board}>
        <h1 id={heading}>Preparing flight search</h1>
        <p className={styles.srOnly} role="status">{route.join(' to ')}</p>
        <div className={styles.display} aria-hidden="true" style={{ '--slots': slots, '--tick': `${tickMs}ms` } as CSSProperties}>
          {rows.map((letters, row) => {
            const start = Math.floor((slots - letters.length) / 2)
            return <div key={row} className={styles.row}>
              <div className={styles.line}>
                {Array.from({ length: slots }, (_, index) => {
                  const distance = Math.abs((index + .5) * 2 / slots - 1)
                  const flipping = tick < 13 + Math.round(distance * 10) + row * 3 + index % 3
                  const letter = flipping ? scramble[(tick * 11 + index * 13 + row * 7 + (index % 5) * tick) % scramble.length]
                    : letters[index - start] ?? ' '
                  return <span key={index} className={styles.tile}>
                    <span className={styles.glyph} key={flipping ? tick : 'settled'} data-flipping={flipping}>{letter}</span>
                  </span>
                })}
              </div>
              {row === 0 && rows.length > 1 && <span className={styles.arrow}>↓</span>}
            </div>
          })}
        </div>
        {legLabel && <p className={styles.leg}>{legLabel}</p>}
      </div>
    </section>
  )
}
