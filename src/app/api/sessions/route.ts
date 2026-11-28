import { api } from '../../../lib/server/runtime.ts'

export const runtime = 'nodejs'

export const POST = (request: Request) => api().create(request)
