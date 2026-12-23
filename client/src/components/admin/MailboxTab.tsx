import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'
import { MailComposer } from './MailComposer'
import { formatEgp } from '../../lib/formatEgp'
import {
  createMailDraft,
  deleteMailDraft,
  deleteMailThread,
  downloadMailAttachment,
  fetchMailCustomer,
  fetchMailSenders,
  fetchMailThread,
  fetchMailThreads,
  sendMailDraft,
  updateMailThread,
  type MailAddress,
  type MailCustomer,
  type MailFolder,
  type MailMessage,
  type MailSender,
  type MailThreadSummary,
} from '../../services/adminMailboxApi'

const FOLDERS: { key: MailFolder; label: string }[] = [
  { key: 'inbox', label: 'Inbox' },
  { key: 'starred', label: 'Starred' },
  { key: 'sent', label: 'Sent' },
  { key: 'drafts', label: 'Drafts' },
  { key: 'archive', label: 'Archive' },
  { key: 'trash', label: 'Trash' },
]
const REFRESH_MS = 60_000

const errorText = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong')
const displayName = ({ name, email }: MailAddress) => name || email || 'Unknown sender'
const formatDate = (value: string) => new Date(value).toLocaleString('en-EG', { dateStyle: 'medium', timeStyle: 'short' })
const formatSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`)

/**
 * Email HTML comes from strangers and this page holds the admin login token, so the frame has no
 * `allow-scripts`. `allow-same-origin` is only there to measure the height, and is safe without scripts.
 */
function EmailHtml({ html }: { html: string }) {
  const [showImages, setShowImages] = useState(false)
  const [height, setHeight] = useState(200)
  const hasRemoteImages = /(src|background)\s*=\s*["']?\s*(https?:)?\/\/|url\(\s*["']?\s*(https?:)?\/\//i.test(html)
  const policy = `default-src 'none'; style-src 'unsafe-inline'; img-src data:${showImages ? ' https: http:' : ''}`
  const srcDoc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="referrer" content="no-referrer"><base target="_blank"><style>body{margin:12px;font:15px/1.6 Arial,sans-serif;color:#171412;background:#fff;overflow-wrap:anywhere}img{max-width:100%;height:auto}</style></head><body dir="auto">${html}</body></html>`

  return (
    <div>
      {hasRemoteImages && !showImages ? (
        <p className="mb-2 text-xs text-scnt-text-muted">
          Images are hidden because they can tell the sender you opened this email.{' '}
          <button type="button" className="underline" onClick={() => setShowImages(true)}>Show images</button>
        </p>
      ) : null}
      <iframe
        title="Email content"
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        srcDoc={srcDoc}
        className="w-full rounded-lg border border-scnt-border/60 bg-white"
        style={{ height }}
        onLoad={(e) => {
          const body = e.currentTarget.contentDocument?.body
          if (body) setHeight(Math.min(body.scrollHeight + 28, 4000))
        }}
      />
    </div>
  )
}

function CustomerPanel({ email }: { email: string }) {
  const [customer, setCustomer] = useState<MailCustomer | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchMailCustomer(email)
      .then((data) => !cancelled && setCustomer(data))
      .catch((err) => !cancelled && setError(errorText(err)))
    return () => {
      cancelled = true
    }
  }, [email])

  if (error) return <p className="text-xs text-scnt-text-muted">Customer details could not load: {error}</p>
  if (!customer) return <p className="text-xs text-scnt-text-muted">Loading customer…</p>

  const { user, orders, offlineSales } = customer
  const purchases = [
    ...orders.map((order) => ({
      id: order._id,
      label: `SCNT-${order._id.slice(-8).toUpperCase()}`,
      detail: order.status,
      total: order.total,
      date: order.createdAt,
    })),
    ...offlineSales.map((sale) => ({ id: sale._id, label: sale.receiptNumber, detail: 'Offline sale', total: sale.total, date: sale.saleDate })),
  ].sort((a, b) => b.date.localeCompare(a.date))

  return (
    <details className="rounded-lg border border-scnt-border/80 px-3 py-2 text-sm" open={purchases.length > 0}>
      <summary className="cursor-pointer">
        {user ? user.full_name : 'No account with this email'}
        {user?.address?.phone ? ` · ${user.address.phone}` : ''} · {purchases.length ? `${purchases.length} recent orders` : 'no orders'}
      </summary>
      <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-xs">
        {purchases.map((purchase) => (
          <li key={purchase.id} className="flex flex-wrap justify-between gap-2">
            <span>{purchase.label} · {purchase.detail}</span>
            <span className="text-scnt-text-muted">{formatEgp(purchase.total, 'en')} · {new Date(purchase.date).toLocaleDateString('en-EG')}</span>
          </li>
        ))}
      </ul>
    </details>
  )
}

export function MailboxTab() {
  const [folder, setFolder] = useState<MailFolder>('inbox')
  const [searchInput, setSearchInput] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [threads, setThreads] = useState<MailThreadSummary[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [refreshes, setRefreshes] = useState(0)
  const refreshList = useCallback(() => setRefreshes((count) => count + 1), [])

  const [threadId, setThreadId] = useState<string | null>(null)
  const [messages, setMessages] = useState<MailMessage[]>([])
  const [senders, setSenders] = useState<MailSender[]>([])
  const [composer, setComposer] = useState<{ draft: MailMessage; notice?: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Only the newest request may update the screen
  const listRequest = useRef(0)
  const threadRequest = useRef(0)

  const loadList = useCallback(async () => {
    const request = ++listRequest.current
    try {
      const data = await fetchMailThreads({ folder, q: query, page })
      if (request !== listRequest.current) return
      setThreads(data.threads)
      setHasMore(data.hasMore)
      setUnreadCount(data.unreadCount)
    } catch (err) {
      if (request === listRequest.current) setError(errorText(err))
    } finally {
      if (request === listRequest.current) setLoading(false)
    }
  }, [folder, query, page])

  useEffect(() => {
    void loadList()
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void loadList()
    }, REFRESH_MS)
    return () => clearInterval(timer)
  }, [loadList, refreshes])

  useEffect(() => {
    fetchMailSenders()
      .then(setSenders)
      .catch((err) => setError(`Send as addresses could not load: ${errorText(err)}`))
  }, [])

  const showList = (next: { folder?: MailFolder; q?: string; page?: number }) => {
    setLoading(true)
    setThreads([])
    setFolder(next.folder ?? folder)
    setQuery(next.q ?? query)
    setPage(next.page ?? 1)
    refreshList()
    closeThread()
  }

  const closeThread = () => {
    threadRequest.current++
    setThreadId(null)
    setMessages([])
    setComposer(null)
  }

  const loadThread = async (id: string) => {
    const request = ++threadRequest.current
    const data = await fetchMailThread(id)
    if (request !== threadRequest.current) return null
    setMessages(data)
    return data
  }

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    setStatus(null)
    try {
      await action()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  const openThread = (id: string) =>
    run(async () => {
      setThreadId(id)
      setMessages([])
      setComposer(null)
      const data = await loadThread(id)
      if (!data) return
      if (data.some((message) => !message.read)) {
        await updateMailThread(id, { read: true })
        void loadList()
      }
      const draft = data.findLast((message) => message.status === 'draft' && !message.trashed)
      if (folder === 'drafts' && draft) setComposer({ draft })
    })

  const changeThread = (changes: Parameters<typeof updateMailThread>[1], message: string, close = true) =>
    run(async () => {
      if (!threadId) return
      await updateMailThread(threadId, changes)
      if (close) closeThread()
      else await loadThread(threadId)
      setStatus(message)
      await loadList()
    })

  const deleteForever = () => {
    if (!threadId || !window.confirm('Delete this conversation and its files forever? This cannot be undone.')) return
    void run(async () => {
      await deleteMailThread(threadId)
      closeThread()
      setStatus('Deleted forever')
      await loadList()
    })
  }

  const compose = (kind: 'new' | 'reply' | 'replyAll' | 'forward', source?: MailMessage) =>
    run(async () => {
      const own = new Set(senders.map(({ email }) => email))
      const emails = (list: MailAddress[]) => list.map(({ email }) => email)
      const received = source?.direction === 'in' ? source.deliveredTo : [source?.from.email ?? '']
      const sender = senders.find(({ email }) => received.includes(email)) ?? senders[0]
      if (!sender) throw new Error('No active sender on your domain was found in Brevo')

      const replyTo = !source ? [] : source.direction === 'in' ? [source.replyTo || source.from.email] : emails(source.to)
      const isReply = kind === 'reply' || kind === 'replyAll'
      const to = isReply ? replyTo : []
      const cc =
        kind === 'replyAll' && source
          ? [...new Set([...(source.direction === 'in' ? emails(source.to) : []), ...emails(source.cc)])].filter(
              (email) => email && !own.has(email) && !source.deliveredTo.includes(email) && !to.includes(email)
            )
          : []

      let quote = ''
      if (source && isReply) {
        quote = `\n\nOn ${formatDate(source.date)}, ${displayName(source.from)} wrote:\n${source.text.trimEnd().replace(/^/gm, '> ')}`
      } else if (source) {
        quote = `\n\n---------- Forwarded message ----------\nFrom: ${displayName(source.from)} <${source.from.email}>\nDate: ${formatDate(source.date)}\nSubject: ${source.subject}\nTo: ${emails(source.to).join(', ')}\n\n${source.text}`
      }
      const prefix = isReply ? 'Re: ' : 'Fwd: '
      const { draft, skippedFiles } = await createMailDraft({
        from: sender.email,
        to,
        cc,
        bcc: [],
        subject: !source ? '' : source.subject.toLowerCase().startsWith(prefix.toLowerCase()) ? source.subject : prefix + source.subject,
        text: `${sender.signature ? `\n\n${sender.signature}` : ''}${quote}`,
        replyTo: isReply ? source?._id : undefined,
        forwardOf: kind === 'forward' ? source?._id : undefined,
      })
      if (!isReply) closeThread()
      setComposer({
        draft,
        notice: skippedFiles.length ? `Not attached, because Brevo cannot send them or they are too large: ${skippedFiles.join(', ')}` : undefined,
      })
    })

  const finishComposer = (message?: string) => {
    setComposer(null)
    setStatus(message ?? null)
    void loadList()
    if (threadId) loadThread(threadId).catch(() => closeThread())
  }

  const resolveUnclear = (message: MailMessage, action: 'retry' | 'delete') => {
    if (action === 'delete' && !window.confirm('Remove this email from the mailbox? It may already have reached the customer.')) return
    void run(async () => {
      if (action === 'retry') await sendMailDraft(message._id)
      else await deleteMailDraft(message._id)
      setStatus(action === 'retry' ? 'Email sent' : 'Removed')
      await loadThread(message.threadId).catch(closeThread)
      await loadList()
    })
  }

  const visible = messages.filter((message) => message._id !== composer?.draft._id)
  const last = visible.findLast((message) => message.status !== 'draft')
  const lastIncoming = visible.findLast((message) => message.direction === 'in')
  const customerEmail = lastIncoming ? lastIncoming.from.email : last?.to[0]?.email
  const inTrash = folder === 'trash'
  const starred = messages.some((message) => message.starred)
  const paneOpen = threadId !== null || composer !== null
  const actionClass = 'rounded-full border border-scnt-border px-3 py-1.5 text-xs hover:bg-scnt-bg-muted/60 disabled:opacity-45'

  return (
    <Card asMotion={false} className="p-3 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Button className="px-6 py-2" onClick={() => void compose('new')} disabled={busy || composer !== null}>Compose</Button>
        <form
          role="search"
          className="flex min-w-0 flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            showList({ q: searchInput.trim() })
          }}
        >
          <input
            type="search"
            aria-label="Search this folder"
            placeholder="Search this folder"
            className="w-full min-w-0 rounded-full border border-scnt-border/80 bg-scnt-bg px-4 py-2 text-sm"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <button type="submit" className={actionClass}>Search</button>
        </form>
        <button type="button" className={actionClass} onClick={() => void run(loadList)} disabled={busy}>Refresh</button>
      </div>

      {error ? <p role="alert" className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm">{error}</p> : null}
      <p role="status" className={status ? 'mb-3 text-sm text-scnt-text-muted' : 'sr-only'}>{status}</p>

      <div className="grid gap-4 lg:grid-cols-[8.5rem_18rem_minmax(0,1fr)]">
        <nav aria-label="Mail folders" className={`${paneOpen ? 'hidden lg:flex' : 'flex'} no-scrollbar gap-1 overflow-x-auto lg:flex-col`}>
          {FOLDERS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              aria-current={folder === key ? 'page' : undefined}
              onClick={() => showList({ folder: key })}
              className={`flex shrink-0 items-center justify-between gap-2 rounded-full px-3 py-2 text-sm ${
                folder === key ? 'bg-scnt-text text-scnt-bg' : 'hover:bg-scnt-bg-muted/60'
              }`}
            >
              {label}
              {key === 'inbox' && unreadCount ? (
                <span className="text-xs font-semibold">
                  {unreadCount}
                  <span className="sr-only"> unread</span>
                </span>
              ) : null}
            </button>
          ))}
        </nav>

        <section aria-label="Conversations" className={`${paneOpen ? 'hidden lg:block' : 'block'} min-w-0`}>
          {loading ? <p className="px-2 py-6 text-sm text-scnt-text-muted">Loading…</p> : null}
          {!loading && !threads.length ? (
            <p className="px-2 py-6 text-sm text-scnt-text-muted">{query ? 'No emails match this search.' : 'Nothing here.'}</p>
          ) : null}
          <ul className="divide-y divide-scnt-border">
            {threads.map((thread) => {
              const { latest } = thread
              const who = latest.direction === 'in' ? displayName(latest.from) : `To: ${latest.to.map(displayName).join(', ') || '(no recipient)'}`
              return (
                <li key={thread._id}>
                  <button
                    type="button"
                    onClick={() => void openThread(thread._id)}
                    className={`block w-full rounded-lg px-2 py-3 text-left text-sm hover:bg-scnt-bg-muted/60 ${threadId === thread._id ? 'bg-scnt-bg-muted' : ''}`}
                  >
                    <span className={`flex justify-between gap-2 ${thread.read ? '' : 'font-bold'}`}>
                      <span className="truncate" dir="auto">
                        {thread.read ? null : <span className="sr-only">Unread. </span>}
                        {who}{thread.count > 1 ? ` (${thread.count})` : ''}
                      </span>
                      <span className="shrink-0 text-xs font-normal text-scnt-text-muted">
                        {new Date(latest.date).toLocaleDateString('en-EG', { day: 'numeric', month: 'short' })}
                      </span>
                    </span>
                    <span className={`block truncate ${thread.read ? '' : 'font-semibold'}`} dir="auto">{latest.subject || '(no subject)'}</span>
                    <span className="block truncate text-xs text-scnt-text-muted" dir="auto">
                      {latest.status === 'sending' ? 'Not confirmed · ' : ''}{thread.starred ? '★ ' : ''}{thread.hasAttachments ? 'Has files · ' : ''}{latest.snippet}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          {page > 1 || hasMore ? (
            <div className="mt-3 flex items-center justify-between text-xs">
              <button type="button" className={actionClass} disabled={page === 1} onClick={() => showList({ page: page - 1 })}>Newer</button>
              Page {page}
              <button type="button" className={actionClass} disabled={!hasMore} onClick={() => showList({ page: page + 1 })}>Older</button>
            </div>
          ) : null}
        </section>

        <section aria-label="Reading pane" className={`${paneOpen ? 'block' : 'hidden lg:block'} min-w-0 space-y-4`}>
          {!paneOpen ? <p className="py-6 text-sm text-scnt-text-muted">Choose a conversation to read it.</p> : null}

          {threadId ? (
            <>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={`${actionClass} lg:hidden`} onClick={closeThread}>Back</button>
                <button type="button" className={actionClass} aria-pressed={starred} disabled={busy} onClick={() => void changeThread({ starred: !starred }, starred ? 'Star removed' : 'Starred', false)}>
                  {starred ? '★ Starred' : '☆ Star'}
                </button>
                {lastIncoming ? (
                  <button type="button" className={actionClass} disabled={busy} onClick={() => void changeThread({ read: false }, 'Marked unread')}>Mark unread</button>
                ) : null}
                {inTrash ? (
                  <>
                    <button type="button" className={actionClass} disabled={busy} onClick={() => void changeThread({ trashed: false }, 'Restored')}>Restore</button>
                    <button type="button" className={actionClass} disabled={busy} onClick={deleteForever}>Delete forever</button>
                  </>
                ) : (
                  <>
                    {folder === 'archive' ? (
                      <button type="button" className={actionClass} disabled={busy} onClick={() => void changeThread({ archived: false }, 'Moved to Inbox')}>Move to Inbox</button>
                    ) : (
                      <button type="button" className={actionClass} disabled={busy} onClick={() => void changeThread({ archived: true }, 'Archived')}>Archive</button>
                    )}
                    <button type="button" className={actionClass} disabled={busy} onClick={() => void changeThread({ trashed: true }, 'Moved to Trash')}>Trash</button>
                  </>
                )}
              </div>
              {!messages.length && busy ? <p className="text-sm text-scnt-text-muted">Loading…</p> : null}
              {messages.length ? <h2 className="font-serif text-2xl" dir="auto">{messages[0].subject || '(no subject)'}</h2> : null}
              {customerEmail ? <CustomerPanel key={customerEmail} email={customerEmail} /> : null}

              {visible.map((message) => (
                <article key={message._id} className="rounded-xl border border-scnt-border bg-scnt-bg-elevated p-4">
                  <header className="mb-3 text-sm">
                    <p className="flex flex-wrap justify-between gap-2">
                      <span className="min-w-0 break-words">
                        <strong dir="auto">{displayName(message.from)}</strong>{' '}
                        {message.from.name ? <span className="text-scnt-text-muted">&lt;{message.from.email}&gt;</span> : null}
                      </span>
                      <time className="text-xs text-scnt-text-muted" dateTime={message.date}>{formatDate(message.date)}</time>
                    </p>
                    <p className="break-words text-xs text-scnt-text-muted">
                      To {message.to.map(({ email }) => email).join(', ') || message.deliveredTo.join(', ') || '(no recipient)'}
                      {message.cc.length ? ` · Cc ${message.cc.map(({ email }) => email).join(', ')}` : ''}
                      {message.bcc.length ? ` · Bcc ${message.bcc.map(({ email }) => email).join(', ')}` : ''}
                    </p>
                    {message.direction === 'in' && !message.senderVerified ? (
                      <p className="mt-2 rounded-lg bg-amber-500/15 px-3 py-1.5 text-xs text-amber-900">
                        Sender not verified. This address could be faked, so check before sharing order details or refunding.
                      </p>
                    ) : null}
                    {message.status === 'sending' ? (
                      <p className="mt-2 rounded-lg bg-amber-500/15 px-3 py-1.5 text-xs text-amber-900">
                        Brevo did not confirm this email, so it may have been sent.{' '}
                        <button type="button" className="underline" disabled={busy} onClick={() => resolveUnclear(message, 'retry')}>Retry</button>{' '}
                        <button type="button" className="underline" disabled={busy} onClick={() => resolveUnclear(message, 'delete')}>Remove</button>
                      </p>
                    ) : null}
                  </header>
                  {message.html ? <EmailHtml html={message.html} /> : <p className="whitespace-pre-wrap break-words text-sm leading-relaxed" dir="auto">{message.text}</p>}
                  {message.attachments.length ? (
                    <ul className="mt-3 flex flex-wrap gap-2 text-xs">
                      {message.attachments.map((file) => (
                        <li key={file._id}>
                          <button type="button" className={actionClass} onClick={() => void run(() => downloadMailAttachment(file))}>
                            <span dir="auto">{file.filename}</span> ({formatSize(file.size)})
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {composer ? null : message.status === 'draft' ? (
                    <button type="button" className={`${actionClass} mt-3`} onClick={() => setComposer({ draft: message })}>Continue draft</button>
                  ) : message.status !== 'sending' ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" className={actionClass} disabled={busy} onClick={() => void compose('reply', message)}>Reply</button>
                      {message.to.length + message.cc.length > 1 ? (
                        <button type="button" className={actionClass} disabled={busy} onClick={() => void compose('replyAll', message)}>Reply all</button>
                      ) : null}
                      <button type="button" className={actionClass} disabled={busy} onClick={() => void compose('forward', message)}>Forward</button>
                    </div>
                  ) : null}
                </article>
              ))}
            </>
          ) : null}

          {composer ? (
            <MailComposer
              key={composer.draft._id}
              draft={composer.draft}
              notice={composer.notice}
              senders={senders}
              onSignatureSaved={(email, signature) =>
                setSenders((current) => current.map((sender) => (sender.email === email ? { ...sender, signature } : sender)))
              }
              onSavedOnLeave={refreshList}
              onDone={finishComposer}
            />
          ) : null}
        </section>
      </div>
    </Card>
  )
}
