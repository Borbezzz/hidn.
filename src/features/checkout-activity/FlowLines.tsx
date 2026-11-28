'use client'

import { useEffect, useRef } from 'react'
import { steps } from './studio-data'
import type { Step } from './studio-data'
import styles from './checkout-studio.module.css'

const connections = [[0, 1], [0, 2], [1, 3], [2, 3]] as const

export function FlowLines({ selected, completed = 0 }: { selected?: Step['id']; completed?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return

    const paint = () => {
      const { clientWidth: width, clientHeight: height } = canvas
      if (!width || !height) return
      const scale = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
      context.setTransform(scale, 0, 0, scale, 0, 0)
      context.lineWidth = 1

      if (!selected) {
        const ink = context.createLinearGradient(0, 0, width, height * 0.3)
        ink.addColorStop(0, '#465e50')
        ink.addColorStop(0.31, '#66836e')
        ink.addColorStop(0.52, '#46564b')
        ink.addColorStop(0.72, '#758f75')
        ink.addColorStop(1, '#394d42')
        context.strokeStyle = ink
        for (let lane = 0; lane < 26; lane += 1) {
          const t = lane / 25
          context.globalAlpha = 0.14 + Math.sin(t * Math.PI) ** 2 * 0.34
          context.beginPath()
          context.moveTo(-12, height * (0.68 + t * 0.39))
          context.bezierCurveTo(width * 0.23, height * (0.98 - t * 0.58),
            width * 0.29, height * (0.33 + t * 0.28), width * 0.51, height * (0.45 + t * 0.065))
          context.bezierCurveTo(width * 0.72, height * (0.59 + t * 0.16),
            width * 0.74, height * (0.46 - t * 0.39), width + 12, height * (0.13 + t * 0.37))
          context.stroke()
        }
        return
      }

      for (const [from, to] of connections) {
        const source = steps[from]
        const target = steps[to]
        const startX = width * source.x / 100
        const startY = height * source.y / 100
        const endX = width * target.x / 100
        const endY = height * target.y / 100
        const middle = (startX + endX) * 0.5
        const active = (source.id === selected || target.id === selected) && from < completed
        context.strokeStyle = active ? '#acc48d' : from < completed ? '#516a56' : '#34433a'
        context.lineWidth = active ? 1.5 : 1
        context.setLineDash(from < completed ? [] : [4, 6])
        context.beginPath()
        context.moveTo(startX, startY)
        context.bezierCurveTo(middle, startY, middle, endY, endX, endY)
        context.stroke()
        if (active) {
          context.fillStyle = '#cadba8'
          context.beginPath()
          context.arc(middle, (startY + endY) / 2, 2.5, 0, Math.PI * 2)
          context.fill()
        }
      }
    }

    paint()
    const observer = new ResizeObserver(paint)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [completed, selected])

  return <canvas ref={ref} className={selected ? styles.graphLines : styles.flowField} aria-hidden="true" />
}
