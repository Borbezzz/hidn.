import { api } from '../../../../lib/server/runtime.ts'

export const runtime = 'nodejs'

type Context = { params: Promise<{ id: string }> }

export const GET = async (request: Request, { params }: Context) => api().get(request, (await params).id)
