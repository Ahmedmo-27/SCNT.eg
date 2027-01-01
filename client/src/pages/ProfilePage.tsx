import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Layout } from '../components/layout/Layout'
import { CircleStrip } from '../components/loyalty/CircleStrip'
import { DiscoveryCard } from '../components/loyalty/DiscoveryCard'
import { ReferralShare } from '../components/loyalty/ReferralShare'
import { PastPurchases } from '../components/profile/PastPurchases'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { StarLoader } from '../components/ui/StarLoader'
import { useCircle } from '../hooks/useCircle'
import { useI18n } from '../i18n/I18nContext'
import type { Locale } from '../i18n/types'
import { activeOrders, currentStep, isOnTheWay, TRACKING_STEPS } from '../lib/activeOrders'
import { addressParts, joinParts } from '../lib/addressText'
import { clearStoredAuthToken, getStoredAuthToken } from '../lib/authStorage'
import { formatEgp } from '../lib/formatEgp'
import { webpSrc } from '../lib/webpSrc'
import { fetchProfile, type AuthUser } from '../services/authApi'
import { cancelMyOrder, fetchMyOrders, type OrderLine, type UserOrder } from '../services/ordersApi'

const RECENT_ORDERS = 5
const linkClass = 'py-1 text-sm font-medium text-scnt-text underline underline-offset-4'

function formatOrderDate(iso: string, locale: Locale, dash: string, timeZone?: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return dash
  return d.toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone,
  })
}

function orderRef(id: string): string {
  const tail = id.replace(/[^a-f0-9]/gi, '').slice(-8).toUpperCase()
  return tail.length > 0 ? `#${tail}` : `#${id.slice(0, 8)}`
}

function lineProductName(line: OrderLine, itemFallback: string, locale: Locale): string {
  const p = line.product && typeof line.product === 'object' ? line.product : null
  const baseName = (locale === 'ar' && p?.translations?.ar?.name) || p?.name || itemFallback
  const size = locale === 'ar' ? line.size?.replace(/\s*ml$/i, ' مل') : line.size
  return size ? `${baseName} (${size})` : baseName
}

function lineProductImage(line: OrderLine): string | null {
  const p = line.product
  if (
    p &&
    typeof p === 'object' &&
    'images' in p &&
    Array.isArray(p.images) &&
    typeof p.images[0] === 'string' &&
    p.images[0].trim()
  ) {
    return p.images[0]
  }
  return null
}

function orderItemsSummary(order: UserOrder, noLines: string, itemFallback: string, locale: Locale): string {
  if (!order.items?.length) return noLines
  return order.items
    .map((line) => `${lineProductName(line, itemFallback, locale)}\u00a0×${line.quantity}`)
    .join(locale === 'ar' ? '، ' : ', ')
}

function orderAddressSummary({ address }: UserOrder, locale: Locale): string | null {
  return address ? joinParts([address.fullName, address.phone, ...addressParts(address, locale)], locale) : null
}

function OrderTracking({ order }: { order: UserOrder }) {
  const { t, locale } = useI18n()
  if (order.status === 'CANCELLED') return null
  const current = currentStep(order)

  return (
    <div className="mt-4 border-t border-scnt-border/50 pt-4">
      <ol className="grid grid-cols-4" aria-label={t('profile.track.title')}>
        {TRACKING_STEPS.map((step, i) => {
          const done = i <= current
          const date = step === 'PENDING' ? order.createdAt : order.statusDates?.[step]
          return (
            <li key={step} aria-current={i === current ? 'step' : undefined} className="relative px-1 text-center text-xs">
              {i > 0 ? (
                <span
                  aria-hidden
                  className={`absolute end-1/2 top-[5px] h-0.5 w-full ${done ? 'bg-scnt-text' : 'bg-scnt-border'}`}
                />
              ) : null}
              <span
                aria-hidden
                className={`relative mx-auto block h-3 w-3 rounded-full border-2 ${
                  done ? 'border-scnt-text bg-scnt-text' : 'border-scnt-border bg-scnt-bg'
                }`}
              />
              <span className={`mt-2 block ${done ? 'font-medium text-scnt-text' : 'text-scnt-text-muted'}`}>
                {step === 'PENDING' ? t('profile.track.placed') : t(`profile.status.${step}`)}
              </span>
              {done && date ? (
                <span className="mt-0.5 block text-[11px] text-scnt-text-muted">
                  {formatOrderDate(date, locale, t('profile.dash'))}
                </span>
              ) : null}
            </li>
          )
        })}
      </ol>
      {order.trackingNote ? (
        <p dir="auto" className="mt-2 whitespace-pre-line break-words text-sm text-scnt-text">
          {order.trackingNote}
        </p>
      ) : null}
    </div>
  )
}

/** The arrival day, or null once it has passed without a delivery. */
function arrivalDay({ expectedDelivery }: UserOrder, locale: Locale): string | null {
  if (!expectedDelivery || expectedDelivery.slice(0, 10) < new Date().toISOString().slice(0, 10)) return null
  return new Date(expectedDelivery).toLocaleDateString(locale === 'ar' ? 'ar-EG' : 'en-EG', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

function LineImage({ line, className }: { line: OrderLine; className: string }) {
  const src = lineProductImage(line)
  const cls = `shrink-0 border border-scnt-border/70 ${className}`
  if (!src) return <div className={`bg-scnt-bg-muted/40 ${cls}`} />
  return (
    <picture className="shrink-0">
      <source srcSet={webpSrc(src)} type="image/webp" />
      <img src={src} alt="" className={`object-cover ${cls}`} loading="lazy" />
    </picture>
  )
}

function OrderDetails({ order, id }: { order: UserOrder; id: string }) {
  const { t, locale } = useI18n()
  const address = orderAddressSummary(order, locale)
  return (
    <div id={id} className="mt-4 border-t border-scnt-border pt-4 text-sm">
      <ul className="space-y-2">
        {order.items.map((line, idx) => (
          <li key={idx} className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <LineImage line={line} className="h-12 w-12 rounded-md" />
              <span className="min-w-0 break-words text-scnt-text-muted">
                {lineProductName(line, t('profile.item'), locale)} ×{line.quantity}
              </span>
            </div>
            <span className="shrink-0 font-medium text-scnt-text">{formatEgp(line.price * line.quantity, locale)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 flex justify-between gap-3 font-medium text-scnt-text">
        <span>{t('profile.orderTotal')}</span>
        <span>{formatEgp(order.total, locale)}</span>
      </p>
      {order.expectedDelivery && order.status !== 'CANCELLED' && currentStep(order) < 3 ? (
        <p className="mt-3 text-scnt-text-muted">
          <span className="text-scnt-text">{t('profile.track.expected')}:</span>{' '}
          {formatOrderDate(order.expectedDelivery, locale, t('profile.dash'), 'UTC')}
        </p>
      ) : null}
      {address ? (
        <p className="mt-3 text-scnt-text-muted">
          <span className="text-scnt-text">{t('profile.orderAddr')}:</span> {address}
        </p>
      ) : null}
    </div>
  )
}

/** Carries the order number to the contact page, written as in our emails and the admin mailbox. */
function HelpLink({ order }: { order: UserOrder }) {
  const { t } = useI18n()
  return (
    <Link to="/contact" state={{ order: `SCNT-${order._id.slice(-8).toUpperCase()}` }} className={linkClass}>
      {t('profile.orderHelp')}
    </Link>
  )
}

/** An order on its way, with its bottles and when they arrive. */
function CurrentOrder({ order, cancel, className }: { order: UserOrder; cancel: ReactNode; className: string }) {
  const { t, locale } = useI18n()
  const [open, setOpen] = useState(false)
  const detailsId = `order-${order._id}`
  const day = arrivalDay(order, locale)

  return (
    <Card asMotion={false} className={`sm:p-8 ${className}`}>
      <h2 className="text-balance font-serif text-3xl leading-tight text-scnt-text sm:text-4xl">
        {day ? t('profile.arriving', { day }) : t(`profile.now.${currentStep(order)}`)}
      </h2>
      <p className="mt-2 text-sm text-scnt-text-muted">
        <bdi>{orderRef(order._id)}</bdi>
        {locale === 'ar' ? '، ' : ', '}
        {formatOrderDate(order.createdAt, locale, t('profile.dash'))}
      </p>
      <div className={`mt-5 flex items-center gap-4 ${order.items.length > 2 ? 'max-sm:flex-col max-sm:items-start' : ''}`}>
        <div className="flex shrink-0 gap-2">
          {order.items.slice(0, 3).map((line, idx) => (
            <LineImage key={idx} line={line} className="h-24 w-16 rounded-lg sm:h-32 sm:w-24" />
          ))}
        </div>
        <ul className="min-w-0 space-y-1.5 text-sm text-scnt-text">
          {order.items.map((line, idx) => (
            <li key={idx} className="break-words">
              {`${lineProductName(line, t('profile.item'), locale)}\u00a0×${line.quantity}`}
            </li>
          ))}
        </ul>
      </div>
      <OrderTracking order={order} />
      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls={detailsId} className={linkClass}>
            {open ? t('profile.hideDetails') : t('profile.viewDetails')}
          </button>
          <HelpLink order={order} />
        </div>
        {cancel}
      </div>
      {open ? <OrderDetails order={order} id={detailsId} /> : null}
    </Card>
  )
}

/** One line per order. Opens to its tracking and details. */
function OrderRow({ order, cancel }: { order: UserOrder; cancel: ReactNode }) {
  const { t, locale } = useI18n()
  const [open, setOpen] = useState(false)
  const detailsId = `order-${order._id}`
  return (
    <li className="py-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={detailsId}
        className="flex w-full items-center gap-3 py-3 text-start text-sm sm:gap-4"
      >
        {order.items?.[0] ? <LineImage line={order.items[0]} className="h-16 w-12 rounded-md" /> : null}
        <span className="min-w-0 flex-1">
          <span className="block break-words text-scnt-text">
            {orderItemsSummary(order, t('profile.noLines'), t('profile.item'), locale)}
          </span>
          <span className="mt-0.5 flex flex-wrap gap-x-3 text-scnt-text-muted">
            <span>{formatOrderDate(order.createdAt, locale, t('profile.dash'))}</span>
            <bdi className="text-scnt-text">{formatEgp(order.total, locale)}</bdi>
          </span>
        </span>
        <span className={`shrink-0 ${order.status === 'CANCELLED' ? 'text-red-700' : 'text-scnt-text'}`}>
          {t(`profile.status.${order.status}`)}
        </span>
        <svg
          viewBox="0 0 12 12"
          className={`h-3 w-3 shrink-0 text-scnt-text-muted transition-transform ${open ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          aria-hidden
        >
          <path d="M2 4l4 4 4-4" />
        </svg>
      </button>
      {open ? (
        <div className="pb-4">
          <p className="text-sm text-scnt-text-muted">
            <bdi>{orderRef(order._id)}</bdi>
          </p>
          <OrderTracking order={order} />
          <OrderDetails order={order} id={detailsId} />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
            <HelpLink order={order} />
            {cancel}
          </div>
        </div>
      ) : null}
    </li>
  )
}

/** Shown until the first order: what one bottle earns, and two ways to choose it. */
function WelcomeCard({ className }: { className: string }) {
  const { t } = useI18n()
  return (
    <Card asMotion={false} className={`sm:flex sm:items-center sm:gap-8 sm:p-8 ${className}`}>
      <DiscoveryCard slots={[{ level: 0 }, { level: 0 }, { level: 0 }]} className="sm:w-56 sm:shrink-0 [&_svg]:h-24" />
      <div className="max-sm:mt-6">
        <h2 className="text-balance font-serif text-3xl leading-tight text-scnt-text">{t('home.circle.title')}</h2>
        <p className="mt-3 text-sm text-scnt-text-muted">{t('profile.noOrdersSub')}</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button to="/shop" className="max-sm:w-full">
            {t('circle.shop')}
          </Button>
          <Button to="/find-your-scnt" variant="outline" className="max-sm:w-full">
            {t('nav.findScnt')}
          </Button>
        </div>
        <Link to="/profile/rewards" className={`mt-4 inline-block ${linkClass}`}>
          {t('profile.seeRewards')}
        </Link>
      </div>
    </Card>
  )
}

export function ProfilePage() {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const [profile, setProfile] = useState<AuthUser | null>(null)
  const [orders, setOrders] = useState<UserOrder[]>([])
  const [ordersFailed, setOrdersFailed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [showAllOrders, setShowAllOrders] = useState(false)
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null)
  const [cancelMessage, setCancelMessage] = useState<{ id: string; error?: string } | null>(null)
  const [timesLinked, setTimesLinked] = useState(0)
  // Points depend on orders, so a cancellation or newly added past purchases reload them.
  const circle = useCircle(cancelMessage ?? timesLinked)

  const load = useCallback(async () => {
    if (!getStoredAuthToken()) return
    setLoading(true)
    const [user, list] = await Promise.allSettled([fetchProfile(), fetchMyOrders()])
    if (!getStoredAuthToken()) {
      navigate('/login', { replace: true })
      return
    }
    setProfile(user.status === 'fulfilled' ? user.value : null)
    setOrders(list.status === 'fulfilled' ? list.value : [])
    setOrdersFailed(list.status === 'rejected')
    setLoading(false)
  }, [navigate])

  useEffect(() => {
    void load()
  }, [load])

  const handleLinked = () => {
    setCancelMessage(null)
    setTimesLinked((n) => n + 1)
    void load()
  }

  const logout = () => {
    clearStoredAuthToken()
    navigate('/', { replace: true })
  }

  const handleCancelOrder = async (orderId: string) => {
    if (!window.confirm(t('profile.cancelConfirm'))) return
    setCancellingOrderId(orderId)
    setCancelMessage(null)
    try {
      const updated = await cancelMyOrder(orderId)
      setOrders((prev) => prev.map((o) => (o._id === orderId ? { ...o, status: updated.status } : o)))
      setCancelMessage({ id: orderId })
    } catch (err) {
      setCancelMessage({ id: orderId, error: err instanceof Error ? err.message : t('profile.cancelNotAllowed') })
    } finally {
      setCancellingOrderId(null)
    }
  }

  if (!getStoredAuthToken()) {
    return <Navigate to="/login" replace />
  }

  const active = activeOrders(orders)
  const others = orders.filter((o) => !isOnTheWay(o))
  // Shop sales earn points too, so a member with no online orders can already have some.
  const isNew = orders.length === 0 && !ordersFailed && circle.data?.balance === 0 && circle.data.pending === 0
  const waitingForPoints = orders.length === 0 && !circle.data && !circle.failed
  // With only orders on their way, the list below them would be empty.
  const showList = !isNew && (active.length === 0 || others.length > 0)
  const address = profile?.address
  const place = address ? joinParts(addressParts({ city: address.city, addressLine2: address.addressLine2 }, locale), locale) : null

  const cancelButton = (order: UserOrder) =>
    order.status === 'PENDING' || order.status === 'CONFIRMED' ? (
      <div className="text-sm text-red-700">
        <button
          type="button"
          onClick={() => void handleCancelOrder(order._id)}
          disabled={cancellingOrderId === order._id}
          className="py-1 underline underline-offset-4 disabled:opacity-50"
        >
          {cancellingOrderId === order._id ? t('profile.cancelling') : t('profile.cancelOrder')}
        </button>
        {cancelMessage?.id === order._id && cancelMessage.error ? <p role="alert">{cancelMessage.error}</p> : null}
      </div>
    ) : null

  return (
    <Layout>
      <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
        <div className="flex items-start justify-between gap-6">
          <h1 className="min-w-0 break-words font-serif text-4xl text-scnt-text sm:text-5xl">
            {profile ? t('profile.hello', { name: profile.full_name }) : t('profile.title')}
          </h1>
          <Button type="button" variant="outline" className="shrink-0 max-sm:hidden" onClick={logout}>
            {t('profile.logout')}
          </Button>
        </div>

        <p role="status" className="mt-4 text-sm font-medium text-emerald-800 empty:mt-0">
          {cancelMessage ? (cancelMessage.error ? null : t('profile.cancelSuccess')) : timesLinked > 0 ? t('past.added') : null}
        </p>

        {profile && !loading ? <PastPurchases profile={profile} onLinked={handleLinked} /> : null}

        {loading || waitingForPoints ? (
          <StarLoader className="py-20" label={t('profile.loading')} />
        ) : (
          // On phones the two columns merge into one list, sorted by the order classes.
          <div className="animate-scnt-enter mt-8 flex flex-col gap-5 lg:grid lg:grid-cols-3 lg:items-start lg:gap-6">
            {active.length > 0 || isNew ? null : <CircleStrip circle={circle} wide className="lg:col-span-3" />}
            <div className="contents lg:col-span-2 lg:flex lg:flex-col lg:gap-6">
              {isNew ? <WelcomeCard className="max-lg:order-1" /> : null}
              {active.map((order, i) => (
                // On phones only the next arrival goes above the points and referral.
                <CurrentOrder key={order._id} order={order} cancel={cancelButton(order)} className={i === 0 ? 'max-lg:order-1' : 'max-lg:order-4'} />
              ))}
              {showList ? (
                <Card asMotion={false} className="max-lg:order-4 sm:px-8">
                  <h2 className="font-serif text-2xl text-scnt-text">{t(active.length > 0 ? 'profile.otherOrders' : 'profile.yourOrders')}</h2>
                  {ordersFailed ? (
                    <>
                      <p className="mt-3 text-sm text-scnt-text-muted">{t('profile.ordersErr')}</p>
                      <button type="button" onClick={() => void load()} className={`mt-2 ${linkClass}`}>
                        {t('profile.retry')}
                      </button>
                    </>
                  ) : orders.length === 0 ? (
                    <>
                      <p className="mt-3 text-sm text-scnt-text-muted">{t('profile.noOrdersSub')}</p>
                      <Button to="/shop" className="mt-5">
                        {t('circle.shop')}
                      </Button>
                    </>
                  ) : (
                    <>
                      <ul className="mt-2 divide-y divide-scnt-border">
                        {(showAllOrders ? others : others.slice(0, RECENT_ORDERS)).map((order) => (
                          <OrderRow key={order._id} order={order} cancel={cancelButton(order)} />
                        ))}
                      </ul>
                      {others.length > RECENT_ORDERS ? (
                        <button type="button" onClick={() => setShowAllOrders((v) => !v)} aria-expanded={showAllOrders} className={`mt-3 ${linkClass}`}>
                          {t(showAllOrders ? 'profile.showFewerOrders' : 'profile.showAllOrders')}
                        </button>
                      ) : null}
                    </>
                  )}
                </Card>
              ) : null}
            </div>
            <div className="contents lg:flex lg:flex-col lg:gap-6">
              {active.length > 0 ? <CircleStrip circle={circle} wide={false} className="max-lg:order-2" /> : null}
              {circle.data ? (
                <ReferralShare code={circle.data.referralCode} points={circle.data.referralPoints} className="max-lg:order-3" />
              ) : null}
              <Card asMotion={false} className="max-lg:order-5">
                <h2 className="font-serif text-2xl text-scnt-text">{t('profile.info')}</h2>
                {profile ? (
                  <div className="mt-3 space-y-1 text-sm text-scnt-text-muted">
                    <p className="break-words">{profile.email}</p>
                    {profile.isEmailVerified === false ? (
                      <p>
                        <Link to="/profile/details" className="text-scnt-text underline underline-offset-4">
                          {t('profile.verify.needed')}
                        </Link>
                      </p>
                    ) : null}
                    <p>{place ?? t('profile.noAddress')}</p>
                  </div>
                ) : (
                  <>
                    <p className="mt-3 text-sm text-scnt-text-muted">{t('profile.loadErr')}</p>
                    <button type="button" onClick={() => void load()} className={`mt-2 ${linkClass}`}>
                      {t('profile.retry')}
                    </button>
                  </>
                )}
                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1">
                  <Link to="/profile/details" className={linkClass}>
                    {t('profile.editInfo')}
                  </Link>
                  {profile?.role === 'admin' ? (
                    <Link to="/admin" className={linkClass}>
                      {t('profile.openAdmin')}
                    </Link>
                  ) : null}
                </div>
              </Card>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={logout}
          className="mx-auto mt-8 block px-4 py-3 text-sm text-scnt-text underline underline-offset-4 sm:hidden"
        >
          {t('profile.logout')}
        </button>
      </div>
    </Layout>
  )
}
