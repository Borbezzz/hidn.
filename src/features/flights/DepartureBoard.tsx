import { useId, type CSSProperties } from 'react'
import styles from './departure-board.module.css'

export function DepartureBoard({ origin, destination, legLabel }: {
  origin: string
  destination: string
  legLabel?: string
}) {
  const heading = useId()
  const stops = [origin, destination].filter(Boolean)
  const route = stops.length ? stops : ['Flight results']

  return (
    <section className={styles.stage} aria-labelledby={heading}>
      <div className={`${styles.board} flight-glass-panel`}>
        <h1 id={heading}>Preparing flight search</h1>
        <p className={styles.srOnly} role="status">{route.join(' to ')}</p>
        <div className={styles.display} aria-hidden="true">
          {route.map((place, row) => (
            <div key={row} className={styles.row}>
              <div className={styles.line}>
                {place.trim().toLocaleUpperCase('en-GB').split(/\s+/).map((word, wordIndex) => (
                  <span key={wordIndex} className={styles.word}>
                    {Array.from(word).map((letter, index) => (
                      <span key={index} className={styles.tile} style={{
                        '--flap-delay': `${36 + row * 80 + Math.min(12, wordIndex * 4 + index) * 14}ms`,
                      } as CSSProperties}>
                        <span>{letter}</span>
                        <span className={styles.flap} />
                      </span>
                    ))}
                  </span>
                ))}
              </div>
              {row === 0 && route.length > 1 && <span className={styles.arrow}>↓</span>}
            </div>
          ))}
        </div>
        {legLabel && <p className={styles.leg}>{legLabel}</p>}
      </div>
    </section>
  )
}
