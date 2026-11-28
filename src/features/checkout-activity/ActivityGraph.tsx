import type { CSSProperties } from 'react'
import { FlowLines, compactPoints } from './FlowLines'
import { steps } from './studio-data'
import type { Step } from './studio-data'
import styles from './activity-graph.module.css'

export type ActivityGraphProps = {
  completed: number
  pending: boolean
  selected: Step['id']
  onSelect: (id: Step['id']) => void
}

export function ActivityGraph({ completed, pending, selected, onSelect }: ActivityGraphProps) {
  return (
    <div className={styles.graph}>
      <div className={styles.plot}>
        <FlowLines selected={selected} completed={completed} />
        <FlowLines selected={selected} completed={completed} compact />
        <ol className={styles.nodes} role="list" aria-label="Checkout steps">
          {steps.map((step, index) => {
            const state = index < completed ? 'Complete'
              : pending && index === completed ? 'In progress' : pending ? 'Queued' : 'Unavailable'
            const { x, y } = compactPoints[step.id]
            const position = {
              '--node-x': step.x + '%',
              '--node-y': step.y + '%',
              '--compact-x': x + '%',
              '--compact-y': y + '%',
            } as CSSProperties

            return (
              <li className={styles.nodeAnchor} key={step.id} style={position}>
                <button type="button" className={styles.node} onClick={() => onSelect(step.id)}
                  aria-label={step.label + ' ' + state} aria-pressed={selected === step.id}
                  aria-controls="checkout-node-evidence" data-state={state}>
                  <span className={styles.marker} aria-hidden="true" />
                  <span className={styles.label}>{step.label}</span>
                </button>
              </li>
            )
          })}
        </ol>
      </div>
    </div>
  )
}
