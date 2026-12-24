/**
 * Google Analytics and the Meta pixel. Each stays off until its ID is set when the site is built.
 * Both count later page changes by themselves, so only sales steps are sent from here.
 */
const GA_ID = import.meta.env.VITE_GA_MEASUREMENT_ID
const PIXEL_ID = import.meta.env.VITE_META_PIXEL_ID

type Fbq = {
  (...args: unknown[]): void
  callMethod?: (...args: unknown[]) => void
  queue: unknown[][]
  push: Fbq
  loaded: boolean
  version: string
}

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
    fbq?: Fbq
    _fbq?: Fbq
  }
}

function loadScript(src: string) {
  const script = document.createElement('script')
  script.async = true
  script.src = src
  document.head.appendChild(script)
}

/** Safe to call on every page: each tracker loads once. */
export function startMarketing() {
  if (GA_ID && !window.gtag) {
    const dataLayer = (window.dataLayer ??= [])
    window.gtag = function () {
      // Google's script reads the arguments object itself and ignores a plain array.
      // eslint-disable-next-line prefer-rest-params
      dataLayer.push(arguments)
    }
    window.gtag('js', new Date())
    window.gtag('config', GA_ID)
    loadScript(`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`)
  }
  if (PIXEL_ID && !window.fbq) {
    const fbq = ((...args: unknown[]) => {
      if (fbq.callMethod) fbq.callMethod(...args)
      else fbq.queue.push(args)
    }) as Fbq
    fbq.queue = []
    fbq.push = fbq
    fbq.loaded = true
    fbq.version = '2.0'
    window.fbq = window._fbq = fbq
    fbq('init', PIXEL_ID)
    fbq('track', 'PageView')
    loadScript('https://connect.facebook.net/en_US/fbevents.js')
  }
}

const META_EVENTS = {
  view_item: 'ViewContent',
  add_to_cart: 'AddToCart',
  begin_checkout: 'InitiateCheckout',
  purchase: 'Purchase',
}

type MarketingItem = { productId: string; name: string; size?: string; price: number; quantity: number }

export function trackSale(
  event: keyof typeof META_EVENTS,
  items: MarketingItem[],
  { value, orderId }: { value?: number; orderId?: string } = {},
) {
  if (typeof window === 'undefined') return
  startMarketing()
  const total = value ?? items.reduce((sum, i) => sum + i.price * i.quantity, 0)
  window.gtag?.('event', event, {
    currency: 'EGP',
    value: total,
    transaction_id: orderId,
    items: items.map((i) => ({
      item_id: i.productId,
      item_name: i.name,
      item_variant: i.size,
      price: i.price,
      quantity: i.quantity,
    })),
  })
  window.fbq?.(
    'track',
    META_EVENTS[event],
    {
      currency: 'EGP',
      value: total,
      content_type: 'product',
      content_ids: items.map((i) => i.productId),
      num_items: items.reduce((sum, i) => sum + i.quantity, 0),
    },
    orderId ? { eventID: orderId } : undefined,
  )
}
