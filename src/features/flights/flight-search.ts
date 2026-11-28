import type { Expense } from '../../lib/contracts'
import type { FlightOption } from './flight-data'

export type FlightSearchMode = 'live' | 'demo'

export type FlightAgentStatus = {
  type: 'agent'
  id: string
  label: string
  status: 'queued' | 'working' | 'complete' | 'error'
  message: string
}

export type FlightSearchEvent =
  | FlightAgentStatus
  | { type: 'option'; option: FlightOption }
  | { type: 'expense'; optionId: string; expense: Expense; agentId?: string }
  | { type: 'shortlist'; options: readonly FlightOption[] }
  | { type: 'complete' }
  | { type: 'error'; message: string }

export type FlightHandoff = { agentId: string; optionId: string; expenseId: string }

export type FlightSearchProgress = {
  agents: readonly FlightAgentStatus[]
  options: readonly FlightOption[]
  status: 'searching' | 'complete' | 'error'
  error: string | null
  handoffs: readonly FlightHandoff[]
}

export const initialFlightProgress: FlightSearchProgress = {
  agents: [], options: [], status: 'searching', error: null, handoffs: [],
}

export function updateFlightProgress(
  previous: FlightSearchProgress, event: FlightSearchEvent,
): FlightSearchProgress {
  switch (event.type) {
    case 'agent': {
      const index = previous.agents.findIndex((agent) => agent.id === event.id)
      const agents = index < 0 ? [...previous.agents, event]
        : previous.agents.map((agent, i) => i === index ? event : agent)
      return { ...previous, agents }
    }
    case 'option': {
      const existing = previous.options.find((option) => option.id === event.option.id)
      const options = existing
        ? previous.options.map((option) => option === existing ? { ...event.option, expenses: existing.expenses } : option)
        : [...previous.options, event.option]
      return { ...previous, options }
    }
    case 'expense': {
      const target = previous.options.find((option) => option.id === event.optionId)
      if (!target || target.expenses.some(({ id }) => id === event.expense.id)) return previous
      const handoffs = event.agentId
        ? [...previous.handoffs, { agentId: event.agentId, optionId: event.optionId, expenseId: event.expense.id }]
        : previous.handoffs
      return {
        ...previous,
        options: previous.options.map((option) => option === target ? { ...option, expenses: [...option.expenses, event.expense] } : option),
        handoffs,
      }
    }
    case 'shortlist': {
      const incoming = event.options.flatMap(({ id: optionId, sourceAgentId: agentId, expenses, evidence }) => {
        if (!agentId) return []
        const existing = previous.options.find(({ id }) => id === optionId)
        return expenses.filter(({ id }) => !evidence?.[id]?.illustrative
          && (!existing?.expenses.some((expense) => expense.id === id) || existing.evidence?.[id]?.illustrative))
          .map(({ id: expenseId }) => ({ agentId, optionId, expenseId }))
      })
      const kept = previous.handoffs.filter(({ optionId, expenseId }) => event.options.some((option) => option.id === optionId
        && option.expenses.some(({ id }) => id === expenseId)))
      return { ...previous, options: event.options, handoffs: [...kept, ...incoming] }
    }
    case 'complete':
      return { ...previous, status: 'complete', handoffs: [] }
    case 'error':
      return { ...previous, status: 'error', error: event.message, handoffs: [] }
  }
}
