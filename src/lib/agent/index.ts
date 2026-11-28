// Server-only entry point for the H Company checkout adapter.
// Import this from a route handler or server module, never from a client component.
export { createHCheckoutAgent, isHConfigured, type HCheckoutAgentOptions } from './h-checkout-agent.ts'
export { HClientError } from './h-client.ts'
