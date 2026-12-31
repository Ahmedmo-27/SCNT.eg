/**
 * Base URL for the Express API (/api/*).
 * - Dev (vite): defaults to same-origin `/api`, which is proxied to the server (see vite.config.ts).
 * - Production: set VITE_API_URL to the public API origin, e.g. https://api.example.com/api
 */
import { clearStoredAuthToken, getStoredAuthToken } from '../lib/authStorage'
import { getOrCreateVisitorId, getOrCreateSessionId } from '../lib/visitorStorage'

export const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ??
  '/api'

type ApiEnvelope<T> =
  | { success: true; message: string; data: T }
  | { success: false; message: string }

async function parseBody(res: Response): Promise<unknown> {
  const text = await res.text()
  if (!text) return null
  try {
    return JSON.parse(text) as unknown
  } catch {
    return text
  }
}

function errorMessageFromBody(body: unknown, fallback: string): string {
  if (body && typeof body === 'object' && 'message' in body) {
    const m = (body as { message: unknown }).message
    if (typeof m === 'string') return m
  }
  if (typeof body === 'string' && body.length > 0) return body
  return fallback
}

type RequestOptions = {
  body?: unknown
  /** required: refuse when signed out. optional: send the token if there is one. */
  auth?: 'required' | 'optional'
  /** Sends the guest ids that link a cart to this browser. */
  visitor?: boolean
}

/** Sends a request and unwraps `data` from the server's envelope. Clears the stored token on 401. */
async function request<T>(method: string, path: string, { body, auth, visitor }: RequestOptions = {}): Promise<T> {
  const token = auth ? getStoredAuthToken() : null
  if (auth === 'required' && !token) throw new Error('Not signed in')

  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`
  if (visitor) {
    headers['x-visitor-id'] = getOrCreateVisitorId()
    headers['x-session-id'] = getOrCreateSessionId()
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const parsed = await parseBody(res)
  if (res.status === 401 && token) clearStoredAuthToken()
  if (!res.ok) throw new Error(errorMessageFromBody(parsed, res.statusText))
  const envelope = parsed as ApiEnvelope<T>
  if (!envelope || typeof envelope !== 'object' || !('success' in envelope)) {
    throw new Error('Invalid API response')
  }
  if (!envelope.success) throw new Error(envelope.message)
  return envelope.data
}

export const apiGetData = <T>(path: string) => request<T>('GET', path)
export const apiPostData = <T>(path: string, body: unknown) => request<T>('POST', path, { body })

export const apiGetDataAuthed = <T>(path: string) => request<T>('GET', path, { auth: 'required' })
export const apiPostDataAuthed = <T>(path: string, body: unknown) =>
  request<T>('POST', path, { body, auth: 'required' })
export const apiPatchDataAuthed = <T>(path: string, body: unknown) =>
  request<T>('PATCH', path, { body, auth: 'required' })
export const apiPutDataAuthed = <T>(path: string, body: unknown) => request<T>('PUT', path, { body, auth: 'required' })
export const apiDeleteDataAuthed = <T>(path: string) => request<T>('DELETE', path, { auth: 'required' })

/** Register and login: the guest ids let the server move the guest cart into the account. */
export const apiPostVisitorData = <T>(path: string, body: unknown) => request<T>('POST', path, { body, visitor: true })

/** Cart, orders and contact form: work for members and guests. */
export const apiGetCartData = <T>(path: string) => request<T>('GET', path, { auth: 'optional', visitor: true })
export const apiPostCartData = <T>(path: string, body: unknown) =>
  request<T>('POST', path, { body, auth: 'optional', visitor: true })

/** Submit a review as a guest (no authentication required) */
export const submitReviewAsGuest = (
  productId: string,
  data: { rating: number; review: string; guestName: string },
): Promise<unknown> => request('PUT', `/products/${productId}/review`, { body: data })
