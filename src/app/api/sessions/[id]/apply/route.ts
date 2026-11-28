import { api } from '../../../../../lib/server/runtime.ts'

export const runtime = 'nodejs'

type Context = { params: Promise<{ id: string }> }

export const POST = async (request: Request, { params }: Context) => api().apply(request, (await params).id)
