import { api } from '../../../../../../lib/server/runtime.ts'

export const runtime = 'nodejs'

type Context = { params: Promise<{ id: string; evidenceId: string }> }

export async function GET(request: Request, { params }: Context) {
  const { id, evidenceId } = await params
  return api().evidence(request, id, evidenceId)
}
