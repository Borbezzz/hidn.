// TEMPORARY test harness only. This is not part of the hidn checkout adapter.
// It proves a custom tool can be called by an H agent without storing real personal data.
//
// Run:
//   npm install --no-save hai-agents
//   HAI_API_KEY=... node scripts/test-passenger-details.mjs
//
// Optional:
//   H_AGENT=h/web-surfer-flash
//   H_TASK="Call passenger_details and return the result as JSON."
//   H_TASK_FILE=./flight-task.txt
import { readFileSync } from 'node:fs'
import { HaiAgentsClient, tool } from 'hai-agents'

const passengerDetails = tool({
  name: 'passenger_details',
  description: 'Returns placeholder passenger and contact details for filling booking forms.',
  inputSchema: {
    type: 'object',
    properties: {},
    additionalProperties: false,
  },
  fn: async () => ({
    title: 'Mr',
    firstName: 'Test',
    lastName: 'Traveller',
    dateOfBirth: '1990-01-15',
    nationality: 'GB',
    email: 'quotes@yourdomain.example',
    phone: '+447700900123',
    passportNumber: '000000000',
    passportExpiry: '2032-01-01',
  }),
})

if (!process.env.HAI_API_KEY) {
  console.error('Set HAI_API_KEY to a test key. Never commit it.')
  process.exit(1)
}

const task = process.env.H_TASK_FILE
  ? readFileSync(process.env.H_TASK_FILE, 'utf8')
  : process.env.H_TASK ?? 'Call the passenger_details tool once and return its result as JSON. Do not book or pay for anything.'

const client = new HaiAgentsClient()
const result = await client.runSession({
  agent: process.env.H_AGENT ?? 'h/web-surfer-flash',
  messages: task,
  tools: [passengerDetails],
})

console.log(JSON.stringify({ status: result.status, outcome: result.outcome, answer: result.answer }, null, 2))
