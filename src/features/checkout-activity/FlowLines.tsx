import { steps } from './studio-data'
import type { Step } from './studio-data'
import styles from './activity-graph.module.css'

const connections = [[0, 1], [0, 2], [1, 3], [2, 3]] as const

export const compactPoints = {
  open: { x: 50, y: 19 },
  items: { x: 24, y: 47 },
  options: { x: 76, y: 47 },
  total: { x: 50, y: 80 },
} satisfies Record<Step['id'], { x: number; y: number }>

export function FlowLines({ selected, completed, compact = false }: {
  selected: Step['id']
  completed: number
  compact?: boolean
}) {
  return (
    <svg className={styles.lines} data-compact={compact} viewBox="0 0 100 100"
      preserveAspectRatio="none" aria-hidden="true">
      {connections.map(([from, to]) => {
        const source = steps[from]
        const target = steps[to]
        const start = compact ? compactPoints[source.id] : source
        const end = compact ? compactPoints[target.id] : target
        const middle = (start.x + end.x) / 2
        const controls = compact
          ? `${end.x} ${start.y} ${end.x} ${(start.y + end.y) / 2}`
          : `${middle} ${start.y} ${middle} ${end.y}`
        const active = from < completed && (source.id === selected || target.id === selected)

        return (
          <path key={`${source.id}-${target.id}`} className={styles.connector} data-active={active}
            d={`M ${start.x} ${start.y} C ${controls} ${end.x} ${end.y}`}
            vectorEffect="non-scaling-stroke" />
        )
      })}
    </svg>
  )
}
