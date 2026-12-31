import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Layout } from '../components/layout/Layout'
import { useI18n } from '../i18n/I18nContext'
import { getStoredAuthToken } from '../lib/authStorage'
import { fetchProfile } from '../services/authApi'
import { sendHelpRequest, type HelpTopic } from '../services/helpApi'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EightPointStar } from '../components/ui/EightPointStar'
import { StarDivider } from '../components/ui/StarDivider'

const INSTAGRAM_USER = 'scnt.eg'
const EMAIL = 'support@scnt-eg.me'
const INSTAGRAM_URL = `https://www.instagram.com/${INSTAGRAM_USER}/`

const TOPICS: { id: HelpTopic; to?: string }[] = [
  { id: 'delivery', to: '/profile' },
  { id: 'change', to: '/profile' },
  { id: 'damaged', to: '/refund-policy' },
  { id: 'return', to: '/refund-policy' },
  { id: 'points', to: '/profile/rewards' },
  { id: 'scent', to: '/find-your-scnt' },
  { id: 'other', to: '/faqs' },
]

const fieldClass =
  'w-full rounded-xl border border-scnt-border/70 bg-scnt-bg px-4 py-3 text-sm text-scnt-text outline-none transition-colors focus:border-scnt-text/60 disabled:opacity-60'
const labelClass = 'mb-2 block text-sm font-medium text-scnt-text'
const linkClass = 'font-medium text-scnt-text underline underline-offset-4'

export function ContactPage() {
  const { t } = useI18n()
  // Set when the customer arrives from one of their orders.
  const linkedOrder = (useLocation().state as { order?: string } | null)?.order ?? ''
  const [topic, setTopic] = useState<HelpTopic | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [order, setOrder] = useState(linkedOrder)
  const [message, setMessage] = useState('')
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const sentRef = useRef<HTMLHeadingElement>(null)
  const sending = status === 'sending'

  useEffect(() => {
    if (!getStoredAuthToken()) return
    fetchProfile()
      .then((user) => {
        setName((v) => v || user.full_name)
        setEmail((v) => v || user.email)
      })
      // The customer can still type both.
      .catch(() => {})
  }, [])

  // The form is replaced by the confirmation, so keyboard and screen reader users are moved to it.
  useEffect(() => {
    if (status === 'sent') sentRef.current?.focus()
  }, [status])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!topic) return
    setStatus('sending')
    try {
      await sendHelpRequest({ topic, name: name.trim(), email: email.trim(), order: order.trim(), message: message.trim() })
      setMessage('')
      setStatus('sent')
    } catch {
      setStatus('error')
    }
  }

  const answerLink = TOPICS.find(({ id }) => id === topic)?.to

  return (
    <Layout>
      <div className="mx-auto max-w-3xl px-5 py-16 sm:px-8 sm:py-20">
        <header>
          <h1 className="font-serif text-4xl text-scnt-text sm:text-5xl">{t('contact.title')}</h1>
          <p className="mt-4 text-lg text-scnt-text-muted">{t('contact.sub')}</p>
          {linkedOrder ? <p className="mt-4 font-medium text-scnt-text">{t('contact.order', { order: linkedOrder })}</p> : null}
        </header>

        <fieldset className="mt-10" disabled={sending}>
          <legend className="font-serif text-2xl text-scnt-text">{t('contact.topicQuestion')}</legend>
          <div className="mt-4 flex flex-wrap gap-2.5">
            {TOPICS.map(({ id }) => (
              <label
                key={id}
                className="cursor-pointer rounded-full border border-scnt-border bg-scnt-bg-elevated/70 px-5 py-2.5 text-sm text-scnt-text transition-colors hover:bg-scnt-bg-elevated has-checked:border-scnt-text has-checked:bg-scnt-text has-checked:text-scnt-bg has-focus-visible:ring-2 has-focus-visible:ring-scnt-text/40 has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-scnt-bg"
              >
                <input
                  type="radio"
                  name="topic"
                  value={id}
                  checked={topic === id}
                  onChange={() => {
                    setTopic(id)
                    setStatus('idle')
                  }}
                  className="sr-only"
                />
                {t(`contact.topic.${id}`)}
              </label>
            ))}
          </div>
        </fieldset>

        {topic ? (
          <div className="mt-6 rounded-2xl bg-[#f3e3d2] p-6 text-scnt-text" aria-live="polite">
            <p className="leading-relaxed">{t(`contact.answer.${topic}`)}</p>
            {answerLink ? (
              <Link to={answerLink} className={`mt-3 inline-block py-1 text-sm ${linkClass}`}>
                {t(`contact.link.${topic}`)}
              </Link>
            ) : null}
          </div>
        ) : null}

        {topic && status === 'sent' ? (
          <Card asMotion={false} className="mt-6 sm:p-8">
            <h2 ref={sentRef} tabIndex={-1} className="font-serif text-2xl text-scnt-text outline-none">
              {t('contact.sentTitle')}
            </h2>
            <p className="mt-2 break-words text-scnt-text-muted">{t('contact.sent', { email: email.trim() })}</p>
          </Card>
        ) : topic ? (
          <Card asMotion={false} className="mt-6 sm:p-8">
            <h2 className="font-serif text-2xl text-scnt-text">{t('contact.formTitle')}</h2>
            <p className="mt-1 text-sm text-scnt-text-muted">{t('contact.formSub')}</p>
            <form className="mt-5 grid gap-5 sm:grid-cols-2" onSubmit={handleSubmit}>
              <div>
                <label htmlFor="help-name" className={labelClass}>
                  {t('reg.fullName')}
                </label>
                <input
                  id="help-name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  maxLength={100}
                  disabled={sending}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="help-email" className={labelClass}>
                  {t('profile.email')}
                </label>
                <input
                  id="help-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  maxLength={254}
                  disabled={sending}
                  className={fieldClass}
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="help-order" className={labelClass}>
                  {t('contact.orderLabel')}
                </label>
                <input
                  id="help-order"
                  type="text"
                  dir="ltr"
                  value={order}
                  onChange={(e) => setOrder(e.target.value)}
                  maxLength={40}
                  disabled={sending}
                  aria-describedby="help-order-hint"
                  className={`${fieldClass} rtl:text-right`}
                />
                <p id="help-order-hint" className="mt-1.5 text-sm text-scnt-text-muted">
                  {t('contact.orderHint')}
                </p>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="help-message" className={labelClass}>
                  {t('contact.message')}
                </label>
                <textarea
                  id="help-message"
                  dir="auto"
                  rows={5}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  required
                  maxLength={5000}
                  disabled={sending}
                  className={fieldClass}
                />
              </div>
              {status === 'error' ? (
                <p className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-scnt-text sm:col-span-2" role="alert">
                  {t('contact.fail', { email: EMAIL })}
                </p>
              ) : null}
              <Button type="submit" className="max-sm:w-full sm:justify-self-start" disabled={sending}>
                {t(sending ? 'contact.sending' : 'contact.submit')}
              </Button>
            </form>
          </Card>
        ) : null}

        <StarDivider className="py-8 sm:py-10" />

        <h2 className="font-serif text-2xl text-scnt-text">{t('contact.direct')}</h2>
        <ul className="mt-4 grid gap-5 sm:grid-cols-2">
          <li>
            <Card asMotion={false} className="h-full">
              <p className="text-sm text-scnt-text-muted">{t('contact.email')}</p>
              <a
                href={`mailto:${EMAIL}${linkedOrder ? `?subject=${encodeURIComponent(linkedOrder)}` : ''}`}
                className={`mt-1 inline-block break-all py-1 ${linkClass}`}
              >
                {EMAIL}
              </a>
            </Card>
          </li>
          <li>
            <Card asMotion={false} className="h-full">
              <p className="text-sm text-scnt-text-muted">{t('contact.ig')}</p>
              <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" className={`mt-1 inline-block py-1 ${linkClass}`}>
                <bdi>@{INSTAGRAM_USER}</bdi>
              </a>
            </Card>
          </li>
        </ul>

        <p className="mt-14 text-center text-sm text-scnt-text-muted">
          <Link to="/" className="inline-flex items-center gap-2 underline-offset-4 transition-opacity hover:opacity-75">
            <EightPointStar size={10} className="opacity-40" />
            {t('contact.back')}
          </Link>
        </p>
      </div>
    </Layout>
  )
}
