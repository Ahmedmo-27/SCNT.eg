import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Layout } from '../components/layout/Layout'
import { Button } from '../components/ui/Button'
import { EightPointStar } from '../components/ui/EightPointStar'
import { EGYPT_GOVERNORATES, getCitiesForGovernorate, locationOptions } from '../data/egyptLocations'
import { DISCOVERY_SET } from '../lib/circle'
import { trackSale } from '../lib/marketing'
import { isEgyptMobile } from '../lib/phone'
import { clearStoredReferral } from '../lib/referral'
import { shippingFee } from '../lib/shipping'
import { getStoredAuthToken } from '../lib/authStorage'
import { fetchProfile, type AuthUser } from '../services/authApi'
import { fetchServerCart, replaceServerCart, updateCartContact } from '../services/cartApi'
import { createOrder } from '../services/ordersApi'
import { CircleNudge } from '../components/loyalty/CircleNudge'
import { DiscoveryCard } from '../components/loyalty/DiscoveryCard'
import { ReferralField } from '../components/loyalty/ReferralField'
import { RewardPicker } from '../components/loyalty/RewardPicker'
import { perfumeTint } from '../data/collectionThemes'
import { fetchLoyalty, rewardValue, type LoyaltyReward, type LoyaltySummary } from '../services/loyaltyApi'
import { useCartStore } from '../store/cartStore'
import { useCatalog } from '../context/CatalogContext'
import { useI18n } from '../i18n/I18nContext'
import { formatEgp } from '../lib/formatEgp'
import type { ProductSummary } from '../types/catalog'
import { webpSrc } from '../lib/webpSrc'

type CheckoutFormState = {
  fullName: string
  phone: string
  email: string
  postalCode: string
  governorate: string
  city: string
  address: string
  notes: string
}

function inferGovernorate(profile: AuthUser): string {
  const g = profile.address?.addressLine2?.trim()
  if (g && (EGYPT_GOVERNORATES as readonly string[]).includes(g)) return g
  return ''
}

function formFromProfile(p: AuthUser): CheckoutFormState {
  const governorate = inferGovernorate(p)
  const cityRaw = p.address?.city?.trim() ?? ''
  const cities = governorate ? getCitiesForGovernorate(governorate) : []
  const city = governorate && cityRaw && cities.includes(cityRaw) ? cityRaw : ''

  return {
    fullName: (p.address?.fullName?.trim() || p.full_name || '').trim(),
    phone: p.address?.phone?.trim() ?? '',
    email: (p.email || '').trim(),
    postalCode: p.address?.postalCode?.trim() ?? '',
    governorate,
    city,
    address: p.address?.addressLine1?.trim() ?? '',
    notes: '',
  }
}

function isInitialCheckoutForm(f: CheckoutFormState): boolean {
  return (
    f.fullName === '' &&
    f.phone === '' &&
    f.email === '' &&
    f.postalCode === '' &&
    f.governorate === '' &&
    f.city === '' &&
    f.address === '' &&
    f.notes === ''
  )
}

const initialForm: CheckoutFormState = {
  fullName: '',
  phone: '',
  email: '',
  postalCode: '',
  governorate: '',
  city: '',
  address: '',
  notes: '',
}

const checkoutSelectClass =
  'w-full rounded-xl border border-scnt-border bg-scnt-bg px-4 py-3 text-sm text-scnt-text outline-none ring-0 transition-colors placeholder:text-scnt-text-muted/65 focus:border-scnt-text/30 disabled:cursor-not-allowed disabled:opacity-50'

function orderRef(id: string): string {
  const tail = id.replace(/[^a-f0-9]/gi, '').slice(-8).toUpperCase()
  return tail.length > 0 ? `#${tail}` : `#${id.slice(0, 8)}`
}

export function CheckoutPage() {
  const { t, locale } = useI18n()
  const items = useCartStore((s) => s.items)
  const promo = useCartStore((s) => s.promo)
  const hydrateFromServer = useCartStore((s) => s.hydrateFromServer)
  const summary = useCartStore((s) => s.summary)
  const clear = useCartStore((s) => s.clear)

  const [form, setForm] = useState<CheckoutFormState>(initialForm)
  const [paymentMethod, setPaymentMethod] = useState<'cod'>('cod')
  const [error, setError] = useState<string | null>(null)
  const [placedOrder, setPlacedOrder] = useState<{
    id: string
    total: number
    points: number
    gift: ProductSummary[]
  } | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [loyalty, setLoyalty] = useState<LoyaltySummary | null>(null)
  const [rewardId, setRewardId] = useState('')
  const [picks, setPicks] = useState<string[]>([])
  const [referral, setReferral] = useState('')
  const { products } = useCatalog()

  const authed = Boolean(getStoredAuthToken())

  useEffect(() => {
    if (placedOrder) return

    let cancelled = false
    ;(async () => {
      try {
        const serverCart = await fetchServerCart()
        if (cancelled) return
        const mapped =
          serverCart.lines?.map((line) => ({
            productId: line.productId,
            name: line.name,
            size: line.size || '100ml',
            price: Number(line.unitPrice || 0),
            quantity: Number(line.quantity || 0),
            image: line.image || '',
          })) ?? []
        hydrateFromServer({
          items: mapped,
          promo: serverCart.appliedPromo,
          summary: serverCart.summary ?? null,
        })
      } catch {
        /* keep local state when sync fails */
      }
    })()

    return () => {
      cancelled = true
    }
  }, [hydrateFromServer, placedOrder])

  useEffect(() => {
    if (!authed || items.length === 0 || placedOrder) return

    let cancelled = false
    ;(async () => {
      try {
        const profile = await fetchProfile()
        if (cancelled) return
        setForm((prev) => (isInitialCheckoutForm(prev) ? formFromProfile(profile) : prev))
      } catch {
        /* keep empty form; submit handles guest */
      }
    })()

    return () => {
      cancelled = true
    }
  }, [authed, items.length, placedOrder])

  useEffect(() => {
    if (!authed) return
    // Checkout still works without points if this fails.
    fetchLoyalty().then(setLoyalty).catch(() => {})
  }, [authed])

  // Early contact capture: Debounce sync to server cart so open/abandoned carts store lead info
  useEffect(() => {
    if (placedOrder) return
    const hasAnyContact =
      form.fullName.trim() ||
      form.phone.trim() ||
      form.email.trim() ||
      form.governorate.trim() ||
      form.city.trim() ||
      form.address.trim()

    if (!hasAnyContact) return

    const timer = setTimeout(() => {
      void updateCartContact({
        fullName: form.fullName.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        governorate: form.governorate.trim(),
        city: form.city.trim(),
        address: form.address.trim(),
      }).catch(() => {})
    }, 1000)

    return () => clearTimeout(timer)
  }, [form.fullName, form.phone, form.email, form.governorate, form.city, form.address, placedOrder])

  const cityOptions = useMemo(
    () => getCitiesForGovernorate(form.governorate),
    [form.governorate],
  )

  const subtotal = useMemo(
    () => items.reduce((acc, i) => acc + i.price * i.quantity, 0),
    [items],
  )
  const promoDiscount = useMemo(() => {
    if (
      summary &&
      Math.abs(Number(summary.subtotal || 0) - subtotal) < 0.001 &&
      Number.isFinite(Number(summary.discount))
    ) {
      return Math.min(subtotal, Math.max(0, Number(summary.discount)))
    }
    if (!promo || subtotal <= 0) return 0
    const serverDiscount = Number(promo.discountAmount)
    if (Number.isFinite(serverDiscount) && serverDiscount > 0) {
      return Math.min(subtotal, Math.max(0, serverDiscount))
    }
    if (promo.discountType === 'PERCENTAGE') {
      const percentageValue = (subtotal * promo.discountValue) / 100
      const capped =
        promo.maxDiscount != null ? Math.min(percentageValue, promo.maxDiscount) : percentageValue
      return Math.min(subtotal, Math.max(0, capped))
    }
    return Math.min(subtotal, Math.max(0, promo.discountValue))
  }, [promo, subtotal, summary])
  const deliveryFee = items.length > 0 ? shippingFee(subtotal, form.governorate) : 0
  const affordableRewards = loyalty?.rewards.filter((r) => loyalty.balance >= r.points) ?? []
  const formatCount = (n: number) => n.toLocaleString(locale === 'ar' ? 'ar-EG' : 'en-EG')
  const isUsable = (r: LoyaltyReward) =>
    r.freeShipping ? deliveryFee > 0 : !r.size || rewardValue(r, items) > 0
  const selectedReward = promo ? undefined : affordableRewards.find((r) => r.id === rewardId && isUsable(r))
  const shipping = selectedReward?.freeShipping ? 0 : deliveryFee
  // Referral gifts are for first orders, so members who already have points never see the field.
  const mayUseReferral = !loyalty || loyalty.balance + loyalty.pending + loyalty.redeemed === 0
  const referralBlocked = Boolean(promo || selectedReward)
  const activeReferral = mayUseReferral && !referralBlocked ? referral : ''
  const picksNeeded = selectedReward?.picks ?? (activeReferral ? DISCOVERY_SET.picks : 0)
  const rewardDiscount = selectedReward ? rewardValue(selectedReward, items) : 0
  const discount = promoDiscount + rewardDiscount
  const total = Math.max(0, subtotal + shipping - discount)
  const giftSet = loyalty?.rewards.find((r) => r.picks)
  const pointsAfter = loyalty
    ? loyalty.balance +
      loyalty.pending -
      (selectedReward?.points ?? 0) +
      Math.floor(Math.max(0, subtotal - discount) * loyalty.pointsPerEgp)
    : 0

  const hasItems = items.length > 0
  useEffect(() => {
    if (hasItems) trackSale('begin_checkout', useCartStore.getState().items)
  }, [hasItems])

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    if (items.length === 0) {
      setError(t('checkout.errEmpty'))
      return
    }

    if (
      !form.fullName.trim() ||
      !form.phone.trim() ||
      !form.governorate.trim() ||
      !form.city.trim() ||
      !form.address.trim()
    ) {
      setError(t('checkout.errFields'))
      return
    }

    if (!isEgyptMobile(form.phone)) {
      setError(t('checkout.errPhone'))
      return
    }

    if (picksNeeded > 0 && picks.length !== picksNeeded) {
      setError(t(activeReferral ? 'referral.pickErr' : 'circle.pickErr', { n: formatCount(picksNeeded) }))
      return
    }

    setError(null)
    setSubmitting(true)

    try {
      const saved = await replaceServerCart(
        items.map((i) => ({ productId: i.productId, quantity: i.quantity, size: i.size || '100ml' })),
      )
      // Prices or products can change while the page is open. Show the new total before taking the order.
      if (Math.abs(saved.summary.subtotal - subtotal) > 0.01 || Math.abs(saved.summary.discount - promoDiscount) > 0.01) {
        hydrateFromServer({
          items: (saved.lines ?? []).map((line) => ({ ...line, size: line.size || '100ml', price: line.unitPrice })),
          promo: saved.appliedPromo,
          summary: saved.summary,
        })
        setError(t('checkout.errChanged'))
        return
      }

      const matcherNotes = items
        .filter((i) => i.metadata?.primary_tester_vial)
        .map(
          (i) =>
            `[SCNT Matcher] Primary Tester: ${i.metadata?.primary_tester_vial} | Complimentary Decant: ${i.metadata?.complimentary_second_vial}${i.metadata?.matched_outing ? ` (Outing: ${i.metadata.matched_outing})` : ''}`
        )
        .join('\n')

      const userNotes = form.notes.trim()
      const combinedNotes = [userNotes, matcherNotes].filter(Boolean).join('\n\n')

      const addressLine1 = combinedNotes
        ? `${form.address.trim()}\n\nNote: ${combinedNotes}`
        : form.address.trim()

      const order = await createOrder(
        {
          fullName: form.fullName.trim(),
          phone: form.phone.trim(),
          city: form.city.trim(),
          addressLine1,
          addressLine2: form.governorate.trim(),
          postalCode: form.postalCode.trim() || undefined,
        },
        form.email.trim() || undefined,
        selectedReward?.id,
        picksNeeded > 0 ? picks : undefined,
        activeReferral || undefined,
      )

      trackSale('purchase', items, { value: order.total, orderId: String(order._id) })
      clear()
      clearStoredReferral()
      setPlacedOrder({
        id: String(order._id),
        total: order.total,
        points: order.pointsEarned ?? 0,
        gift: picksNeeded > 0 ? products.filter((p) => picks.includes(p.apiId)) : [],
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : t('checkout.errPlace'))
    } finally {
      setSubmitting(false)
    }
  }

  const orderSummaryAside = (
    <aside className="h-fit rounded-2xl border border-scnt-border bg-scnt-bg-elevated/55 p-6 sm:p-8">
      <h2 className="font-serif text-2xl text-scnt-text">{t('checkout.summary')}</h2>
      <ul className="mt-6 space-y-4 border-b border-scnt-border pb-6">
        {items.map((i) => (
          <li key={`${i.productId}-${i.size || '100ml'}`} className="flex items-center gap-3">
            <picture>
              <source srcSet={webpSrc(i.image)} type="image/webp" />
              <img
                src={i.image}
                alt={i.name}
                className="h-12 w-12 rounded-md object-cover ring-1 ring-scnt-border"
                loading="lazy"
              />
            </picture>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-scnt-text">{i.name}</p>
              <p className="text-xs text-scnt-text-muted">
                {locale === 'ar' ? (i.size === '50ml' ? '50 مل' : '100 مل') : (i.size || '100ml')} · {i.quantity} × {formatEgp(i.price, locale)}
              </p>
            </div>
            <p className="text-sm text-scnt-text">{formatEgp(i.quantity * i.price, locale)}</p>
          </li>
        ))}
      </ul>
      <dl className="mt-6 space-y-3 text-sm">
        <div className="flex items-center justify-between text-scnt-text-muted">
          <dt>{t('cart.subtotal')}</dt>
          <dd>{formatEgp(subtotal, locale)}</dd>
        </div>
        <div className="flex items-center justify-between text-scnt-text-muted">
          <dt>{t('cart.shipping')}</dt>
          <dd>{items.length > 0 && shipping === 0 ? t('checkout.freeShip') : formatEgp(shipping, locale)}</dd>
        </div>
        {picksNeeded > 0 ? (
          <div className="flex items-center justify-between text-green-700">
            <dt>{t('circle.setName')}</dt>
            <dd>{t('circle.onUs')}</dd>
          </div>
        ) : null}
        {discount > 0 ? (
          <div className="flex items-center justify-between text-green-700">
            <dt>
              {rewardDiscount > 0
                ? t('circle.discount')
                : promo
                  ? t('checkout.discountPromo', { code: promo.code })
                  : t('cart.discount')}
            </dt>
            <dd>-{formatEgp(discount, locale)}</dd>
          </div>
        ) : null}
        {discount > 0 ? (
          <div className="flex items-center justify-between text-scnt-text-muted">
            <dt>{t('cart.oldTotal')}</dt>
            <dd className="line-through">{formatEgp(subtotal + shipping, locale)}</dd>
          </div>
        ) : null}
        <div className="flex items-center justify-between border-t border-scnt-border pt-3 font-medium text-scnt-text">
          <dt>{discount > 0 ? t('cart.newTotal') : t('cart.total')}</dt>
          <dd>{formatEgp(total, locale)}</dd>
        </div>
      </dl>
      <p className="mt-4 text-xs text-scnt-text-muted">{t('product.deliveryTime')}</p>
    </aside>
  )

  return (
    <Layout>
      <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8">
        <h1 className="font-serif text-4xl text-scnt-text">{t('checkout.title')}</h1>
        <p className="mt-3 max-w-2xl text-sm text-scnt-text-muted">{t('checkout.sub')}</p>

        {placedOrder ? (
          <div className="mt-10 rounded-2xl border border-scnt-border bg-scnt-bg-elevated/55 p-8">
            <h2 className="font-serif text-3xl text-scnt-text">{t('checkout.placed')}</h2>
            <p className="mt-3 max-w-xl text-scnt-text-muted">
              {t('checkout.thanks')} {t('product.deliveryTime')}
            </p>
            <p className="mt-4 text-sm text-scnt-text">
              <span className="text-scnt-text-muted">{t('checkout.ref')} </span>
              <span className="font-mono font-semibold">{orderRef(placedOrder.id)}</span>
            </p>
            <p className="mt-1 text-sm text-scnt-text">
              <span className="text-scnt-text-muted">{t('checkout.charged')} </span>
              <span className="font-medium">{formatEgp(placedOrder.total, locale)}</span>
              <span className="text-scnt-text-muted"> {t('checkout.incShip')}</span>
            </p>
            {placedOrder.points > 0 ? (
              <p className="mt-1 text-sm text-scnt-text-muted">
                {t('circle.earned', { n: formatCount(placedOrder.points) })}
              </p>
            ) : null}
            {placedOrder.gift.length > 0 ? (
              <div className="mt-8 max-w-md">
                <h3 className="font-serif text-2xl text-scnt-text">{t('circle.packed')}</h3>
                <DiscoveryCard
                  className="mt-4"
                  slots={placedOrder.gift.map((p) => ({
                    level: 1,
                    color: perfumeTint[p.collection],
                    name: p.name,
                  }))}
                />
              </div>
            ) : null}
            <div className="mt-6 flex flex-wrap gap-3">
              {authed ? (
                <Button to="/profile">{t('checkout.viewOrders')}</Button>
              ) : null}
              <Button to="/shop">{t('checkout.continue')}</Button>
              <Button to="/" variant="ghost">
                {t('checkout.backHome')}
              </Button>
            </div>
          </div>
        ) : items.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-scnt-border bg-scnt-bg-elevated/50 p-8">
            <p className="text-scnt-text-muted">{t('checkout.empty')}</p>
            <div className="mt-6 flex gap-3">
              <Button to="/shop">{t('cart.shopFragrances')}</Button>
              <Button to="/cart" variant="ghost">
                {t('checkout.backCart')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-10 grid gap-8 lg:grid-cols-[1.15fr_0.85fr]">
            <form
              onSubmit={onSubmit}
              className="rounded-2xl border border-scnt-border bg-scnt-bg-elevated/50 p-6 sm:p-8"
            >
              <h2 className="font-serif text-2xl text-scnt-text">{t('checkout.delivery')}</h2>
              {!authed ? (
                <>
                  <p className="mt-2 text-sm text-scnt-text-muted">
                    {t('checkout.guestNote')}{' '}
                    <Link
                      to="/login"
                      state={{ from: '/checkout' }}
                      className="text-scnt-text underline underline-offset-4"
                    >
                      {t('checkout.login')}
                    </Link>
                  </p>
                  <CircleNudge amount={subtotal - discount} returnTo="/checkout" className="mt-4" />
                </>
              ) : null}

              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <label className="space-y-2 sm:col-span-2">
                  <span className="text-sm text-scnt-text">{t('checkout.fullName')}</span>
                  <input
                    type="text"
                    value={form.fullName}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, fullName: e.target.value }))
                    }
                    required
                    className="w-full rounded-xl border border-scnt-border bg-scnt-bg px-4 py-3 text-sm text-scnt-text outline-none ring-0 transition-colors placeholder:text-scnt-text-muted/65 focus:border-scnt-text/30"
                    placeholder={t('checkout.phName')}
                  />
                </label>
                <label className="space-y-2">
                  <span className="text-sm text-scnt-text">{t('checkout.phone')}</span>
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, phone: e.target.value }))
                    }
                    required
                    autoComplete="tel"
                    className="w-full rounded-xl border border-scnt-border bg-scnt-bg px-4 py-3 text-sm text-scnt-text outline-none ring-0 transition-colors placeholder:text-scnt-text-muted/65 focus:border-scnt-text/30"
                    placeholder="01xxxxxxxxx"
                  />
                </label>
                <label className="space-y-2">
                  <span className="text-sm text-scnt-text">
                    {locale === 'ar' ? 'البريد الإلكتروني (اختياري)' : 'Email address (optional)'}
                  </span>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, email: e.target.value }))
                    }
                    autoComplete="email"
                    className="w-full rounded-xl border border-scnt-border bg-scnt-bg px-4 py-3 text-sm text-scnt-text outline-none ring-0 transition-colors placeholder:text-scnt-text-muted/65 focus:border-scnt-text/30"
                    placeholder="name@example.com"
                  />
                </label>
                <label className="space-y-2 sm:col-span-2">
                  <span className="text-sm text-scnt-text">{t('checkout.postal')}</span>
                  <input
                    type="text"
                    value={form.postalCode}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, postalCode: e.target.value }))
                    }
                    autoComplete="postal-code"
                    className="w-full rounded-xl border border-scnt-border bg-scnt-bg px-4 py-3 text-sm text-scnt-text outline-none ring-0 transition-colors placeholder:text-scnt-text-muted/65 focus:border-scnt-text/30"
                    placeholder={t('checkout.phPostal')}
                  />
                </label>
                <label className="space-y-2 sm:col-span-2">
                  <span className="text-sm text-scnt-text">{t('checkout.gov')}</span>
                  <select
                    value={form.governorate}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        governorate: e.target.value,
                        city: '',
                      }))
                    }
                    required
                    className={checkoutSelectClass}
                  >
                    <option value="">{t('checkout.selGov')}</option>
                    {locationOptions(EGYPT_GOVERNORATES, locale).map(({ value, label }) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-2 sm:col-span-2">
                  <span className="text-sm text-scnt-text">{t('checkout.city')}</span>
                  <select
                    value={form.city}
                    disabled={!form.governorate}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, city: e.target.value }))
                    }
                    required
                    className={checkoutSelectClass}
                  >
                    <option value="">
                      {form.governorate ? t('checkout.selCity') : t('checkout.selGovFirst')}
                    </option>
                    {locationOptions(cityOptions, locale).map(({ value, label }) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-2 sm:col-span-2">
                  <span className="text-sm text-scnt-text">{t('checkout.address')}</span>
                  <textarea
                    value={form.address}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, address: e.target.value }))
                    }
                    required
                    rows={4}
                    className="w-full resize-y rounded-xl border border-scnt-border bg-scnt-bg px-4 py-3 text-sm text-scnt-text outline-none ring-0 transition-colors placeholder:text-scnt-text-muted/65 focus:border-scnt-text/30"
                    placeholder={t('checkout.phAddr')}
                  />
                </label>
                <label className="space-y-2 sm:col-span-2">
                  <span className="text-sm text-scnt-text">{t('checkout.notes')}</span>
                  <textarea
                    value={form.notes}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, notes: e.target.value }))
                    }
                    rows={3}
                    className="w-full resize-y rounded-xl border border-scnt-border bg-scnt-bg px-4 py-3 text-sm text-scnt-text outline-none ring-0 transition-colors placeholder:text-scnt-text-muted/65 focus:border-scnt-text/30"
                    placeholder={t('checkout.phNotes')}
                  />
                  {items.some((i) => i.metadata?.primary_tester_vial) && (
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-scnt-text-muted">
                      <EightPointStar size={9} className="text-scnt-text opacity-70" />
                      <span>
                        {locale === 'ar'
                          ? 'سيتم تضمين عينات التجربة المجانية المنسقة تلقائياً مع طلبك.'
                          : 'Your complimentary discovery testers are automatically attached to this order.'}
                      </span>
                    </p>
                  )}
                </label>
              </div>

              {affordableRewards.length > 0 ? (
                <RewardPicker
                  rewards={affordableRewards}
                  selected={selectedReward}
                  isUsable={isUsable}
                  hasPromo={Boolean(promo)}
                  disabled={submitting}
                  picks={picks}
                  onSelect={setRewardId}
                  onPick={setPicks}
                />
              ) : giftSet ? (
                <p className="mt-8 flex items-start gap-3 rounded-xl bg-[#ecd5bf]/60 p-4 text-sm text-scnt-text">
                  <EightPointStar size={12} className="mt-1 shrink-0" />
                  {pointsAfter >= giftSet.points
                    ? t('circle.nextGift')
                    : t('circle.nextLeft', { n: formatCount(giftSet.points - pointsAfter) })}
                </p>
              ) : null}

              {mayUseReferral ? (
                <ReferralField
                  code={referral}
                  onCode={setReferral}
                  blocked={referralBlocked}
                  disabled={submitting}
                  picks={picks}
                  onPick={setPicks}
                />
              ) : null}

              <div className="mt-8 rounded-xl border border-scnt-border/80 bg-scnt-bg p-4">
                <p className="text-sm font-medium text-scnt-text">{t('checkout.pay')}</p>
                <label className="mt-3 flex items-start gap-3 rounded-lg border border-scnt-border/70 bg-scnt-bg-elevated/60 p-3">
                  <input
                    type="radio"
                    name="payment-method"
                    checked={paymentMethod === 'cod'}
                    onChange={() => setPaymentMethod('cod')}
                    className="mt-1"
                  />
                  <span>
                    <span className="block text-sm text-scnt-text">{t('checkout.cod')}</span>
                    <span className="block text-xs text-scnt-text-muted">{t('checkout.codHint')}</span>
                  </span>
                </label>
              </div>

              {/* On phones the summary sits above the button, so the total is seen before ordering. */}
              <div className="mt-8 lg:hidden">{orderSummaryAside}</div>

              {error ? (
                <p className="mt-4 text-sm text-red-700" role="alert">
                  {error}
                </p>
              ) : null}

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={submitting}>
                  {submitting ? t('checkout.placing') : t('checkout.place')}
                </Button>
                <Link
                  to="/cart"
                  className="text-sm text-scnt-text underline-offset-4 hover:underline"
                >
                  {t('checkout.backCart')}
                </Link>
              </div>
            </form>

            <div className="hidden lg:block">{orderSummaryAside}</div>
          </div>
        )}
      </div>
    </Layout>
  )
}
