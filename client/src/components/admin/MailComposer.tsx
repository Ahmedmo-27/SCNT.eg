import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '../ui/Button'
import {
  deleteMailDraft,
  removeMailAttachment,
  saveMailSignature,
  sendMailDraft,
  updateMailDraft,
  uploadMailAttachment,
  type MailAddress,
  type MailDraftInput,
  type MailMessage,
  type MailSender,
} from '../../services/adminMailboxApi'

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024
const QUOTE_START = /^(On .+ wrote:|---------- Forwarded message ----------)$/m
const fieldClass = 'w-full min-w-0 rounded-lg border border-scnt-border/80 bg-scnt-bg px-3 py-2 text-sm'

const joinAddresses = (list: MailAddress[]) => list.map(({ email }) => email).join(', ')
const splitAddresses = (value: string) => value.split(/[,;\s]+/).filter(Boolean)
const errorText = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong')

function swapSignature(text: string, previous: string, next: string): string {
  if (previous && text.includes(previous)) return text.replace(previous, () => next)
  if (!next) return text
  const quoteAt = text.search(QUOTE_START)
  if (quoteAt < 0) return `${text.trimEnd()}\n\n${next}`
  return `${text.slice(0, quoteAt).trimEnd()}\n\n${next}\n\n${text.slice(quoteAt)}`
}

type MailComposerProps = {
  draft: MailMessage
  senders: MailSender[]
  notice?: string
  onSignatureSaved: (email: string, signature: string) => void
  /** Called when unsaved text was saved because the admin moved away. */
  onSavedOnLeave: () => void
  /** Called when the composer is finished: sent, discarded or closed with the draft kept. */
  onDone: (message?: string) => void
}

export function MailComposer({ draft, senders, notice, onSignatureSaved, onSavedOnLeave, onDone }: MailComposerProps) {
  const [form, setForm] = useState({
    from: draft.from.email,
    to: joinAddresses(draft.to),
    cc: joinAddresses(draft.cc),
    bcc: joinAddresses(draft.bcc),
    subject: draft.subject,
    text: draft.text,
  })
  const [attachments, setAttachments] = useState(draft.attachments)
  const [showCopies, setShowCopies] = useState(draft.cc.length + draft.bcc.length > 0)
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'failed'>('saved')
  const [busy, setBusy] = useState<'sending' | 'uploading' | 'closing' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [signature, setSignature] = useState<string | null>(null)

  const unsaved = useRef<MailDraftInput | null>(null)
  const saveQueue = useRef<Promise<void>>(Promise.resolve())
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  /** Saves run one after another, so an older version can never overwrite a newer one. */
  const flush = useCallback((): Promise<void> => {
    clearTimeout(timer.current)
    const run = saveQueue.current
      .catch(() => {})
      .then(async () => {
        const input = unsaved.current
        if (!input) return
        unsaved.current = null
        setSaveState('saving')
        try {
          await updateMailDraft(draft._id, input)
          setSaveState(unsaved.current ? 'saving' : 'saved')
        } catch (err) {
          unsaved.current ??= input
          setSaveState('failed')
          throw err
        }
      })
    saveQueue.current = run
    return run
  }, [draft._id])

  // Keeps the last words typed when the admin moves to another tab or conversation
  useEffect(
    () => () => {
      if (unsaved.current) flush().then(onSavedOnLeave, () => {})
    },
    [flush, onSavedOnLeave]
  )

  const change = (changes: Partial<typeof form>) => {
    const next = { ...form, ...changes }
    setForm(next)
    setSaveState('saving')
    unsaved.current = {
      ...next,
      to: splitAddresses(next.to),
      cc: splitAddresses(next.cc),
      bcc: splitAddresses(next.bcc),
    }
    clearTimeout(timer.current)
    timer.current = setTimeout(() => flush().catch(() => {}), 1000)
  }

  const signatureOf = (email: string) => senders.find((sender) => sender.email === email)?.signature || ''

  const run = async (kind: NonNullable<typeof busy>, action: () => Promise<void>) => {
    setBusy(kind)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(null)
    }
  }

  const send = () =>
    run('sending', async () => {
      await flush()
      await sendMailDraft(draft._id)
      onDone('Email sent')
    })

  const close = () =>
    run('closing', async () => {
      await flush()
      const written = form.text.replace(signatureOf(form.from), '').trim()
      const isBlank = !form.to.trim() && !form.subject.trim() && !written && !attachments.length
      if (isBlank) await deleteMailDraft(draft._id)
      onDone(isBlank ? undefined : 'Draft saved')
    })

  const discard = () => {
    if (!window.confirm('Delete this draft? This cannot be undone.')) return
    void run('closing', async () => {
      clearTimeout(timer.current)
      unsaved.current = null
      await saveQueue.current.catch(() => {})
      unsaved.current = null
      await deleteMailDraft(draft._id)
      onDone('Draft deleted')
    })
  }

  const upload = (files: File[]) =>
    run('uploading', async () => {
      let size = attachments.reduce((sum, file) => sum + file.size, 0)
      for (const file of files) {
        size += file.size
        if (size > MAX_ATTACHMENT_BYTES) throw new Error('Attachments can be 10 MB in total per email')
        setAttachments(await uploadMailAttachment(draft._id, file))
      }
    })

  const saveSignature = () =>
    run('closing', async () => {
      const next = (signature || '').trim()
      const previous = signatureOf(form.from)
      await saveMailSignature(form.from, next)
      onSignatureSaved(form.from, next)
      change({ text: swapSignature(form.text, previous, next) })
      setSignature(null)
    })

  return (
    <form
      className="grid gap-3 rounded-xl border border-scnt-border bg-scnt-bg-elevated p-4"
      aria-label="Write email"
      onSubmit={(e) => {
        e.preventDefault()
        void send()
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-w-0 basis-full items-center gap-2 text-sm sm:flex-1">
          <span className="w-16 shrink-0 text-scnt-text-muted">Send as</span>
          <select
            className={fieldClass}
            value={form.from}
            disabled={busy === 'sending'}
            onChange={(e) => {
              const from = e.target.value
              change({ from, text: swapSignature(form.text, signatureOf(form.from), signatureOf(from)) })
              setSignature(null)
            }}
          >
            {senders.some(({ email }) => email === form.from) ? null : (
              <option value={form.from}>{form.from ? `${form.from} (not active in Brevo)` : 'Choose an address'}</option>
            )}
            {senders.map((sender) => (
              <option key={sender.email} value={sender.email}>
                {sender.name} ({sender.email})
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="text-xs underline"
          disabled={!senders.some(({ email }) => email === form.from)}
          onClick={() => setSignature(signature === null ? signatureOf(form.from) : null)}
        >
          Signature
        </button>
        {showCopies ? null : (
          <button type="button" className="text-xs underline" onClick={() => setShowCopies(true)}>
            Cc / Bcc
          </button>
        )}
      </div>

      {signature !== null ? (
        <div className="grid gap-2 rounded-lg border border-scnt-border/80 p-3">
          <label className="grid gap-1 text-xs text-scnt-text-muted">
            Signature for {form.from}
            <textarea
              className={`${fieldClass} text-scnt-text`}
              dir="auto"
              rows={3}
              maxLength={2000}
              value={signature}
              onChange={(e) => setSignature(e.target.value)}
            />
          </label>
          <button type="button" className="justify-self-start text-xs underline" onClick={() => void saveSignature()} disabled={busy !== null}>
            Save signature
          </button>
        </div>
      ) : null}

      {(showCopies ? (['to', 'cc', 'bcc'] as const) : (['to'] as const)).map((field) => (
        <label key={field} className="flex items-center gap-2 text-sm">
          <span className="w-16 shrink-0 capitalize text-scnt-text-muted">{field}</span>
          <input
            className={fieldClass}
            value={form[field]}
            placeholder={field === 'to' ? 'name@example.com, another@example.com' : undefined}
            onChange={(e) => change({ [field]: e.target.value })}
            required={field === 'to'}
          />
        </label>
      ))}
      <label className="flex items-center gap-2 text-sm">
        <span className="w-16 shrink-0 text-scnt-text-muted">Subject</span>
        <input className={fieldClass} dir="auto" value={form.subject} maxLength={500} onChange={(e) => change({ subject: e.target.value })} />
      </label>
      <textarea
        className={`${fieldClass} min-h-56 leading-relaxed`}
        dir="auto"
        aria-label="Message"
        value={form.text}
        onChange={(e) => change({ text: e.target.value })}
        required
      />

      {attachments.length ? (
        <ul className="flex flex-wrap gap-2 text-xs">
          {attachments.map((file) => (
            <li key={file._id} className="flex items-center gap-2 rounded-full border border-scnt-border/80 px-3 py-1">
              <span className="max-w-48 truncate" dir="auto">{file.filename}</span>
              <button
                type="button"
                aria-label={`Remove ${file.filename}`}
                disabled={busy !== null}
                onClick={() => void run('uploading', async () => setAttachments(await removeMailAttachment(draft._id, file._id)))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {notice ? <p className="text-sm text-amber-800">{notice}</p> : null}
      {error ? <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm">{error}</p> : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" className="px-6 py-2" disabled={busy !== null}>{busy === 'sending' ? 'Sending…' : 'Send'}</Button>
        <label className="cursor-pointer text-sm underline focus-within:outline-2">
          {busy === 'uploading' ? 'Working…' : 'Attach files'}
          <input
            type="file"
            multiple
            className="sr-only"
            disabled={busy !== null}
            onChange={(e) => {
              const files = Array.from(e.target.files || [])
              e.target.value = ''
              void upload(files)
            }}
          />
        </label>
        <span className="text-xs text-scnt-text-muted" aria-live="polite">
          {saveState === 'saved' ? 'Draft saved' : saveState === 'saving' ? 'Saving…' : 'Draft not saved'}
        </span>
        <span className="ml-auto flex gap-4 text-sm">
          <button type="button" className="underline" onClick={discard} disabled={busy !== null}>Delete draft</button>
          <button type="button" className="underline" onClick={() => void close()} disabled={busy !== null}>Close</button>
        </span>
      </div>
    </form>
  )
}
