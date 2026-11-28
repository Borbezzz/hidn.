import { getSandboxCart, removeSandboxExpense, resetSandboxCart } from '../../../cart-store.ts'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ cartRef: string }> }

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

const error = (code: string, message: string, status: number) =>
  json({ error: { code, message } }, status)

function redirectToCart(request: Request, cartRef: string, message?: string) {
  const url = new URL('/sandbox', request.url)
  url.searchParams.set('cart', cartRef)
  if (message) url.searchParams.set('error', message)
  return Response.redirect(url, 303)
}

export async function GET(_request: Request, { params }: Context) {
  const { cartRef } = await params
  const cart = await getSandboxCart(cartRef)
  if (!cart) return error('cart_not_found', 'This sandbox cart has expired.', 404)
  return json({ cart })
}

export async function POST(request: Request, { params }: Context) {
  const { cartRef } = await params
  const contentType = request.headers.get('content-type') ?? ''
  const formPost = contentType.includes('application/x-www-form-urlencoded')
    || contentType.includes('multipart/form-data')

  let action: unknown
  let id: unknown
  let revision: number | undefined
  if (formPost) {
    const form = await request.formData()
    action = form.get('action')
    id = form.get('id')
    revision = Number(form.get('revision'))
  } else {
    let body: unknown
    try {
      body = await request.json()
    } catch {
      return error('invalid_json', 'Send a JSON body.', 400)
    }
    if (!body || typeof body !== 'object' || !('action' in body)) {
      return error('invalid_request', 'Choose an action for the sandbox cart.', 422)
    }
    action = (body as { action?: unknown }).action
    id = (body as { id?: unknown }).id
  }

  if (action === 'remove') {
    if (typeof id !== 'string' || id.length === 0) {
      return formPost
        ? redirectToCart(request, cartRef, 'Choose an expense to remove.')
        : error('invalid_request', 'Send the expense ID to remove.', 422)
    }
    const result = await removeSandboxExpense(cartRef, id, undefined, revision)
    if (!result.ok) {
      return formPost
        ? redirectToCart(request, cartRef, result.message)
        : error(result.code, result.message, result.code === 'cart_not_found' ? 404 : result.code === 'expense_not_found' ? 422 : 409)
    }
    return formPost ? redirectToCart(request, cartRef) : json({ cart: result.cart })
  }

  if (action === 'reset') {
    const result = await resetSandboxCart(cartRef)
    if (!result.ok) {
      return formPost
        ? redirectToCart(request, cartRef, result.message)
        : error(result.code, result.message, result.code === 'cart_changed' ? 409 : 404)
    }
    return formPost ? redirectToCart(request, cartRef) : json({ cart: result.cart })
  }

  return formPost
    ? redirectToCart(request, cartRef, 'Unknown sandbox cart action.')
    : error('invalid_request', 'Unknown sandbox cart action.', 422)
}
