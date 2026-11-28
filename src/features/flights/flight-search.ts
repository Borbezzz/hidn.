import type { Expense } from '../../lib/contracts'
import type { FlightOption } from './flight-data'

export type FlightSearchMode = 'live' | 'demo'

export type FlightAgentStatus = {
  type: 'agent'
  id: string
  label: string
  status: 'working' | 'complete' | 'error'
  message: string
}

export type FlightSearchEvent =
  | FlightAgentStatus
  | { type: 'option'; option: FlightOption }
  | { type: 'expense'; optionId: string; expense: Expense }
  | { type: 'shortlist'; options: readonly FlightOption[] }
  | { type: 'complete' }
  | { type: 'error'; message: string }

export type FlightSearchProgress = {
  agents: readonly FlightAgentStatus[]
  options: readonly FlightOption[]
  status: 'searching' | 'complete' | 'error'
  error: string | null
}

export const initialFlightProgress: FlightSearchProgress = {
  agents: [], options: [], status: 'searching', error: null,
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
    case 'expense':
      return {
        ...previous,
        options: previous.options.map((option) => option.id === event.optionId
          && !option.expenses.some((expense) => expense.id === event.expense.id)
          ? { ...option, expenses: [...option.expenses, event.expense] }
          : option),
      }
    case 'shortlist':
      return { ...previous, options: event.options }
    case 'complete':
      return { ...previous, status: 'complete' }
    case 'error':
      return { ...previous, status: 'error', error: event.message }
  }
}
