import { API_BASE, apiDeleteDataAuthed, apiGetDataAuthed, apiPatchDataAuthed, apiPostDataAuthed, apiPutDataAuthed } from './api'
import { getStoredAuthToken } from '../lib/authStorage'

export type MailFolder = 'inbox' | 'starred' | 'sent' | 'drafts' | 'archive' | 'trash'
export type MailStatus = 'received' | 'draft' | 'sending' | 'sent'

export interface MailAddress {
  name: string
  email: string
}

export interface MailAttachment {
  _id: string
  filename: string
  size: number
}

export interface MailMessage {
  _id: string
  threadId: string
  direction: 'in' | 'out'
  status: MailStatus
  from: MailAddress
  to: MailAddress[]
  cc: MailAddress[]
  bcc: MailAddress[]
  replyTo: string
  deliveredTo: string[]
  subject: string
  text: string
  html: string
  attachments: MailAttachment[]
  senderVerified: boolean
  read: boolean
  starred: boolean
  archived: boolean
  trashed: boolean
  date: string
}

export interface MailThreadSummary {
  _id: string
  latest: Pick<MailMessage, 'direction' | 'status' | 'from' | 'to' | 'subject' | 'date'> & { snippet: string }
  count: number
  read: boolean
  starred: boolean
  hasAttachments: boolean
}

export interface MailSender extends MailAddress {
  signature: string
}

export interface MailDraftInput {
  from: string
  to: string[]
  cc: string[]
  bcc: string[]
  subject: string
  text: string
}

export interface MailCustomer {
  user: { full_name: string; email: string; createdAt: string; address?: { phone?: string } } | null
  orders: { _id: string; total: number; status: string; createdAt: string; items: { quantity: number }[] }[]
  offlineSales: { _id: string; receiptNumber: string; total: number; saleDate: string }[]
}

const base = '/admin/mailbox'
const id = encodeURIComponent

export function fetchMailThreads(params: { folder: MailFolder; q: string; page: number }) {
  const query = new URLSearchParams({ folder: params.folder, q: params.q, page: String(params.page) })
  return apiGetDataAuthed<{ threads: MailThreadSummary[]; hasMore: boolean; unreadCount: number }>(`${base}/threads?${query}`)
}

export const fetchMailThread = (threadId: string) =>
  apiGetDataAuthed<MailMessage[]>(`${base}/threads/${id(threadId)}`)

export const updateMailThread = (
  threadId: string,
  changes: Partial<Pick<MailMessage, 'read' | 'starred' | 'archived' | 'trashed'>>
) => apiPatchDataAuthed<unknown>(`${base}/threads/${id(threadId)}`, changes)

export const deleteMailThread = (threadId: string) => apiDeleteDataAuthed<unknown>(`${base}/threads/${id(threadId)}`)

export const createMailDraft = (input: MailDraftInput & { replyTo?: string; forwardOf?: string }) =>
  apiPostDataAuthed<{ draft: MailMessage; skippedFiles: string[] }>(`${base}/drafts`, input)

export const updateMailDraft = (draftId: string, input: MailDraftInput) =>
  apiPutDataAuthed<MailMessage>(`${base}/drafts/${id(draftId)}`, input)

export const deleteMailDraft = (draftId: string) => apiDeleteDataAuthed<null>(`${base}/drafts/${id(draftId)}`)

export const sendMailDraft = (draftId: string) => apiPostDataAuthed<MailMessage>(`${base}/drafts/${id(draftId)}/send`, {})

export const removeMailAttachment = (draftId: string, fileId: string) =>
  apiDeleteDataAuthed<MailAttachment[]>(`${base}/drafts/${id(draftId)}/attachments/${id(fileId)}`)

export const fetchMailSenders = () => apiGetDataAuthed<MailSender[]>(`${base}/senders`)

export const saveMailSignature = (email: string, text: string) =>
  apiPutDataAuthed<unknown>(`${base}/signatures/${id(email)}`, { text })

export const fetchMailCustomer = (email: string) => apiGetDataAuthed<MailCustomer>(`${base}/customer?email=${id(email)}`)

async function fileRequest(path: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(`${API_BASE}${base}${path}`, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${getStoredAuthToken()}` },
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null
    throw new Error(body?.message || res.statusText || 'The file could not be transferred')
  }
  return res
}

export async function uploadMailAttachment(draftId: string, file: File): Promise<MailAttachment[]> {
  const res = await fileRequest(`/drafts/${id(draftId)}/attachments?filename=${id(file.name)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: file,
  })
  return ((await res.json()) as { data: MailAttachment[] }).data
}

export async function downloadMailAttachment(file: MailAttachment): Promise<void> {
  const url = URL.createObjectURL(await (await fileRequest(`/attachments/${id(file._id)}`)).blob())
  const link = document.createElement('a')
  link.href = url
  link.download = file.filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
