import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Layout } from '../components/layout/Layout'
import { useCatalog } from '../context/CatalogContext'
import { getRelatedProducts, mapApiProductToSummary } from '../lib/catalogMappers'
import { apiGetData } from '../services/api'
import type { ApiProduct, ProductSummary } from '../types/catalog'
import { Button } from '../components/ui/Button'
import { EightPointStar } from '../components/ui/EightPointStar'
import { StarRating } from '../components/ui/StarRating'
import { ScentPyramid } from '../components/product/ScentPyramid'
import { ProductImageCarousel } from '../components/product/ProductImageCarousel'
import { ProductRecommendations } from '../components/product/ProductRecommendations'
import { StarLoader } from '../components/ui/StarLoader'
import { useCartStore } from '../store/cartStore'
import { useWishlistStore } from '../store/wishlistStore'
import { PlaceholderPage } from './PlaceholderPage'
import { useI18n } from '../i18n/I18nContext'
import { formatEgp } from '../lib/formatEgp'
import { trackSale } from '../lib/marketing'
import { FREE_SHIPPING_MIN_EGP, SHIPPING_FEE_EGP } from '../lib/shipping'
import { Seo } from '../components/seo/Seo'
import {
  buildBreadcrumbSchema,
  buildFaqSchema,
  buildOrganizationSchema,
  buildProductSchema,
  buildWebsiteSchema,
} from '../seo/schema'

const cardShell =
  'rounded-2xl bg-scnt-bg-elevated/65 p-6 ring-1 ring-scnt-border/90 backdrop-blur-md'

export function ProductPage() {
  const { t, locale } = useI18n()
  const { id } = useParams()
  const { collections, products } = useCatalog()
  const [fetched, setFetched] = useState<{ id: string; product: ProductSummary }>()
  // The loaded catalogue already has the product, so show it while the full record arrives.
  const product = fetched?.id === id ? fetched?.product : products.find((p) => p.id === id)
  const [pending, setPending] = useState(true)
  const [selectedSize, setSelectedSize] = useState<string>('50ml')
  const addItem = useCartStore((s) => s.addItem)
  const toggleWishlist = useWishlistStore((s) => s.toggleItem)
  const isWishlisted = useWishlistStore((s) => (product ? s.hasItem(product.apiId) : false))
  const [justAdded, setJustAdded] = useState(false)

  useEffect(() => {
    if (!justAdded) return
    const t = window.setTimeout(() => setJustAdded(false), 2400)
    return () => window.clearTimeout(t)
  }, [justAdded])

  useEffect(() => {
    if (!id) {
      return
    }
    let cancelled = false
    queueMicrotask(() => {
      if (!cancelled) setPending(true)
    })
    apiGetData<ApiProduct>(`/products/${id}`)
      .then((raw) => {
        if (!cancelled) setFetched({ id, product: mapApiProductToSummary(raw, locale) })
      })
      .catch(() => {
        if (!cancelled) setFetched(undefined)
      })
      .finally(() => {
        if (!cancelled) setPending(false)
      })
    return () => {
      cancelled = true
    }
  }, [id, locale])

  const viewedId = product?.apiId
  useEffect(() => {
    if (!viewedId || !product) return
    trackSale('view_item', [{ productId: viewedId, name: product.name, price: product.price, quantity: 1 }])
    // Once per product: the full record replaces the catalogue one a moment later.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewedId])

  const [buyRow, setBuyRow] = useState<HTMLDivElement | null>(null)
  const [showBuyBar, setShowBuyBar] = useState(false)

  // The mobile bar stands in for the main button, and makes way for the footer.
  useEffect(() => {
    if (!buyRow) return
    const visible = new Set<Element>()
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((e) => (e.isIntersecting ? visible.add(e.target) : visible.delete(e.target)))
      setShowBuyBar(visible.size === 0)
    })
    observer.observe(buyRow)
    const footer = document.querySelector('footer')
    if (footer) observer.observe(footer)
    return () => observer.disconnect()
  }, [buyRow])

  if (!id) {
    return (
      <PlaceholderPage title={t('product.notFound')} subtitle={t('product.notFoundSub')} />
    )
  }

  if (pending && !product) {
    return (
      <Layout>
        <StarLoader className="py-32" label={t('product.loading')} />
      </Layout>
    )
  }

  if (!product) {
    return (
      <PlaceholderPage title={t('product.notFound')} subtitle={t('product.notFoundSub')} />
    )
  }

  const col = collections.find((x) => x.id === product.collection)
  const accent = col?.accent ?? '#2a2622'
  const related = getRelatedProducts(products, product.id, 3)
  const path = `/product/${product.id}`
  const productDescription = `${product.name} by SCNT.eg. Inspired by ${product.inspiredBy}. Top notes: ${product.topNotes.join(', ')}. Heart notes: ${product.heartNotes.join(', ')}. Base notes: ${product.baseNotes.join(', ')}.`
  const isAr = locale === 'ar'
  const quickAnswers = [
    {
      question: t('product.faq.inspiredQuestion', { name: product.name }),
      answer: t('product.faq.inspiredAnswer', { name: product.name, fragrance: product.inspiredBy }),
    },
    {
      question: isAr ? `لمن يناسب عطر ${product.name}؟` : `Who is ${product.name} best for?`,
      answer: isAr
        ? `صُمم ${product.name} ${product.gender === 'female' ? 'للنساء' : 'للرجال'} الذين يفضلون ${product.vibeSentence}.`
        : `${product.name} is designed for ${product.gender === 'female' ? 'women' : 'men'} who enjoy ${product.vibeSentence.toLowerCase()}.`,
    },
    {
      question: isAr ? `ما هي النوتات العطرية الأساسية في ${product.name}؟` : `What are the main notes in ${product.name}?`,
      answer: isAr
        ? `مقدمة العطر: ${product.topNotes.join('، ')}. قلب العطر: ${product.heartNotes.join('، ')}. قاعدة العطر: ${product.baseNotes.join('، ')}.`
        : `Top notes: ${product.topNotes.join(', ')}. Heart notes: ${product.heartNotes.join(', ')}. Base notes: ${product.baseNotes.join(', ')}.`,
    },
    {
      question: isAr ? `إلى أي عائلة عطرية ينتمي ${product.name}؟` : `What fragrance family does ${product.name} belong to?`,
      answer: isAr
        ? `ينتمي ${product.name} إلى مجموعة ${col?.name ?? product.collection} من SCNT.eg.`
        : `${product.name} belongs to the ${col?.name ?? product.collection} collection by SCNT.eg.`,
    },
  ]

  const breadcrumbSchema = buildBreadcrumbSchema([
    { name: 'Home', path: '/' },
    { name: 'Collections', path: '/collections' },
    {
      name: col?.name ?? product.collection,
      path: col ? `/collections/${col.id}` : '/collections',
    },
    { name: product.name, path },
  ])

  const productSchema = buildProductSchema({
    product,
    collectionName: col?.name ?? product.collection,
    description: productDescription,
    image: product.galleryImages[0] ?? '/collections/covers/executive-cover.png',
    path,
  })

  const availableSizes =
    product.sizes && product.sizes.length > 0
      ? product.sizes
      : [
          { size: '50ml', label: locale === 'ar' ? '50 مل' : '50ml', price: 500 },
          { size: '100ml', label: locale === 'ar' ? '100 مل' : '100ml', price: product.price || 750 },
        ]
  const currentOption = availableSizes.find((s) => s.size === selectedSize) ?? availableSizes[0]
  const currentPrice = currentOption.price
  const currentLabel = currentOption.label

  function handleAddToCart() {
    if (!product) return
    addItem({
      productId: product.apiId,
      name: product.name,
      size: currentOption.size,
      price: currentPrice,
      quantity: 1,
      image: product.galleryImages[0],
    })
    setJustAdded(true)
  }

  function handleToggleWishlist() {
    if (!product) return
    toggleWishlist({
      productId: product.apiId,
      slug: product.id,
      name: product.name,
      size: currentOption.size,
      price: currentPrice,
      image: product.galleryImages[0],
      inspiredBy: product.inspiredBy,
      collection: col?.name ?? product.collection,
    })
  }

  return (
    <Layout collection={product.collection}>
      <Seo
        title={`${product.name} Perfume in Egypt`}
        description={productDescription}
        path={path}
        type="product"
        image={product.galleryImages[0]}
        jsonLd={[
          buildOrganizationSchema(),
          buildWebsiteSchema(),
          breadcrumbSchema,
          productSchema,
          buildFaqSchema(quickAnswers),
        ]}
      />
      <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-16">
        <nav className="mb-10 text-xs text-scnt-text-muted">
          <Link to="/" className="hover:text-scnt-text">
            {t('product.breadcrumb.home')}
          </Link>
          <span className="mx-2 opacity-40">/</span>
          <Link to="/collections" className="hover:text-scnt-text">
            {t('product.breadcrumb.collections')}
          </Link>
          <span className="mx-2 opacity-40">/</span>
          {col ? (
            <Link
              to={`/collections/${col.id}`}
              className="hover:text-scnt-text"
            >
              {col.name}
            </Link>
          ) : null}
        </nav>

        <div className="grid gap-12 lg:grid-cols-12 lg:grid-rows-[auto_1fr] lg:items-start">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: 0.65,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="relative min-w-0 lg:col-span-7"
          >
            <motion.div
              className="pointer-events-none absolute -inset-8 -z-10 rounded-[2rem] opacity-90"
              style={{
                background: `radial-gradient(ellipse 80% 70% at 50% 45%, ${accent}2e, transparent 68%), radial-gradient(circle at 50% 88%, rgba(255,255,255,0.5), transparent 45%)`,
              }}
              animate={{
                opacity: [0.85, 1, 0.85],
              }}
              transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
              aria-hidden
            />
            <div
              className="absolute -inset-2 -z-10 rounded-[1.5rem] opacity-50 blur-3xl"
              style={{
                background: `radial-gradient(circle at 50% 40%, ${accent}40, transparent 62%)`,
              }}
              aria-hidden
            />
            <div className={`rounded-2xl bg-scnt-bg-elevated/55 p-3 ring-1 ring-scnt-border/90 backdrop-blur-md sm:p-4`}>
              <ProductImageCarousel
                productId={product.id}
                productName={product.name}
                images={product.galleryImages}
                gradient={product.placeholderGradient}
                accent={accent}
              />
            </div>
          </motion.div>

          <div className="min-w-0 lg:col-span-5 lg:row-span-2">
            <p className="text-xs uppercase tracking-[0.28em] text-scnt-text-muted">
              {col?.name}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <h1 className="font-serif text-4xl text-scnt-text sm:text-5xl">{product.name}</h1>
              <span className="rounded-full border border-scnt-border bg-scnt-bg-elevated/60 px-4 py-1.5 text-xs font-medium uppercase tracking-[0.2em] text-scnt-text">
                {product.gender === 'female' ? t('product.forHer') : t('product.forHim')}
              </span>
            </div>
            {/* Prominently displayed fragrance inspiration */}
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center gap-2.5 rounded-xl border border-scnt-accent/50 bg-scnt-accent/10 px-4 py-2 shadow-sm backdrop-blur-md">
                <span className="text-xs font-bold uppercase tracking-[0.2em] text-scnt-accent">
                  {t('product.inspiredBy')}
                </span>
                <span className="h-3.5 w-px bg-scnt-accent/40" aria-hidden />
                <span className="font-serif text-base sm:text-lg font-semibold text-scnt-text tracking-wide">
                  {product.inspiredBy}
                </span>
              </div>
            </div>
            {col ? (
              <p className="mt-4 font-serif text-xl italic text-scnt-text-muted sm:text-2xl">
                {col.heroTagline}
              </p>
            ) : null}
            <p className="mt-4 text-base leading-relaxed text-scnt-text/90 sm:text-[1.05rem]">
              {product.vibeSentence}
            </p>

            <div className={`mt-8 ${cardShell}`}>
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2 border-b border-scnt-border/90 pb-5">
                <p className="font-serif text-2xl text-scnt-text">{formatEgp(currentPrice, locale)}</p>
                <span className="text-scnt-text/25">·</span>
                <p className="text-sm text-scnt-text-muted">
                  {t('product.formatEdp')} · {currentLabel}
                </p>
              </div>

              {/* Bottle Size Selector */}
              <div className="border-b border-scnt-border/90 py-4">
                <div className="flex items-center justify-between">
                  <label className="text-[0.72rem] font-semibold uppercase tracking-[0.24em] text-scnt-text/75">
                    {t('product.size')}
                  </label>
                  <span className="text-xs font-medium text-scnt-text-muted">
                    {currentLabel} · {formatEgp(currentPrice, locale)}
                  </span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2.5">
                  {availableSizes.map((opt) => {
                    const isSelected = selectedSize === opt.size
                    return (
                      <button
                        key={opt.size}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setSelectedSize(opt.size)}
                        className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-all ${
                          isSelected
                            ? 'border-scnt-text bg-scnt-text text-scnt-bg shadow-sm scale-[1.02]'
                            : 'border-scnt-border/80 bg-scnt-bg/60 text-scnt-text hover:border-scnt-text/50 hover:bg-scnt-bg-elevated/80'
                        }`}
                      >
                        <span>{opt.label}</span>
                        <span className={`text-xs ${isSelected ? 'text-scnt-bg/85 font-normal' : 'text-scnt-text-muted font-normal'}`}>
                          ({formatEgp(opt.price, locale)})
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
              <div ref={setBuyRow} className="mt-6 flex flex-wrap items-center gap-4">
                <div className="relative">
                  <Button type="button" onClick={handleAddToCart}>
                    {t('product.addToCart')}
                  </Button>
                  <AnimatePresence>
                    {justAdded ? (
                      <motion.span
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{
                          duration: 0.65,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        className="pointer-events-none absolute -bottom-8 left-1/2 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap text-xs text-scnt-text-muted"
                      >
                        <motion.span
                          initial={{ scale: 0 }}
                          animate={{ scale: 1 }}
                          transition={{ type: 'spring', stiffness: 380, damping: 22 }}
                        >
                          <EightPointStar size={10} className="opacity-60" />
                        </motion.span>
                        {t('product.addedToast')}
                      </motion.span>
                    ) : null}
                  </AnimatePresence>
                </div>
                <button
                  type="button"
                  onClick={handleToggleWishlist}
                  className="inline-flex items-center gap-1.5 text-sm text-scnt-text-muted transition-colors duration-[var(--duration-scnt)] ease-[var(--ease-scnt)] hover:text-scnt-text"
                  aria-label={
                    isWishlisted
                      ? t('pc.rmWishlist', { name: product.name })
                      : t('pc.addWishlist', { name: product.name })
                  }
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill={isWishlisted ? 'currentColor' : 'none'}
                    stroke="currentColor"
                    strokeWidth="1.8"
                    aria-hidden
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 21s-7-4.3-9-8.5C1.2 8.5 3.3 5 7 5c2 0 3.4 1 5 3 1.6-2 3-3 5-3 3.7 0 5.8 3.5 4 7.5C19 16.7 12 21 12 21z"
                    />
                  </svg>
                  {isWishlisted ? t('product.savedWishlist') : t('product.addWishlist')}
                </button>
              </div>
              {/* The top margin leaves room for the "added" message under the button. */}
              <div className="mt-10 space-y-1.5 text-sm leading-relaxed text-scnt-text">
                <p>{t('product.testerLine')}</p>
                <p className="text-scnt-text-muted">
                  {t('product.deliveryLine', {
                    fee: formatEgp(SHIPPING_FEE_EGP, locale),
                    min: formatEgp(FREE_SHIPPING_MIN_EGP, locale),
                  })}
                </p>
              </div>
              <Link
                to={`/review?product=${product.id}`}
                className="mt-4 inline-flex items-center gap-1.5 text-sm text-scnt-text-muted transition-colors duration-[var(--duration-scnt)] ease-[var(--ease-scnt)] hover:text-scnt-text"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  aria-hidden
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm3.5-9c.83 0 1.5-.67 1.5-1.5S16.33 8 15.5 8 14 8.67 14 9.5s.67 1.5 1.5 1.5zm-7 0c.83 0 1.5-.67 1.5-1.5S9.33 8 8.5 8 7 8.67 7 9.5 7.67 11 8.5 11zm3.5 6.5c2.33 0 4.31-1.46 5.11-3.5H6.89c.8 2.04 2.78 3.5 5.11 3.5z"
                  />
                </svg>
                {t('product.leaveReview')}
              </Link>
              {product.rating !== undefined && product.rating > 0 && (
                <div className="mt-8 border-t border-scnt-border/90 pt-4">
                  <div className="flex items-center gap-2">
                    <StarRating rating={product.rating} size="md" />
                    <span className="text-xs text-scnt-text-muted uppercase tracking-wider">
                      {product.reviews && product.reviews[0]?.guestName
                        ? product.reviews[0].guestName
                        : t('review.guest')}
                    </span>
                  </div>
                  {product.reviews && product.reviews.length > 0 && (
                    <p className="mt-3 text-sm italic text-scnt-text/80">"{product.reviews[0].review}"</p>
                  )}
                </div>
              )}
              <p className="mt-4 text-xs tracking-wide text-scnt-text-muted">
                {t('product.concHint')}
              </p>
            </div>

            <div className={`mt-8 ${cardShell}`}>
              <p className="text-xs uppercase tracking-[0.28em] text-scnt-text-muted">{t('product.scentStory')}</p>
              <p className="mt-4 text-base leading-relaxed text-scnt-text sm:text-[1.05rem]">
                {product.emotionalStory}
              </p>
              <div className="mt-5 rounded-xl border border-scnt-accent/30 bg-scnt-accent/10 p-4">
                <span className="text-xs font-bold uppercase tracking-[0.2em] text-scnt-accent">
                  {t('product.olfactoryTribute')}
                </span>
                <p className="mt-1 font-serif text-sm sm:text-base font-medium text-scnt-text">
                  {t('product.inspiredByNote', { fragrance: product.inspiredBy })}
                </p>
              </div>
              <p className="mt-5 text-sm leading-relaxed text-scnt-text-muted">
                <span className="text-scnt-text/80">{t('product.livesLike')} </span>
                {product.lifestyleLine}
              </p>
            </div>

          </div>

          <div className="min-w-0 lg:col-span-7">
            <ScentPyramid
              topNotes={product.topNotes}
              heartNotes={product.heartNotes}
              baseNotes={product.baseNotes}
            />

            <div className="mt-10 space-y-4 rounded-2xl bg-scnt-bg-elevated/65 p-6 ring-1 ring-scnt-border/90 backdrop-blur-md">
              <h2 className="font-serif text-2xl text-scnt-text">
                {isAr ? 'إجابات سريعة' : 'Quick answers'}
              </h2>
              {quickAnswers.map((item) => (
                <article key={item.question} className="space-y-1.5">
                  <h3 className="text-sm font-medium uppercase tracking-[0.15em] text-scnt-text-muted">
                    {item.question}
                  </h3>
                  <p className="text-sm leading-relaxed text-scnt-text/90">{item.answer}</p>
                </article>
              ))}
            </div>
          </div>
        </div>

        <ProductRecommendations
          items={related}
          title={t('product.recTitle')}
          subtitle={t('product.recSub')}
        />
      </div>

      {showBuyBar ? (
        <div className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-4 border-t border-scnt-border bg-scnt-bg-elevated px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-12px_32px_-20px_rgba(42,38,34,0.35)] lg:hidden">
          <div className="min-w-0">
            <p className="truncate text-xs text-scnt-text-muted">
              {product.name} · {currentLabel}
            </p>
            <p className="font-medium tabular-nums text-scnt-text">{formatEgp(currentPrice, locale)}</p>
          </div>
          <Button type="button" className="min-h-11 shrink-0 px-6" onClick={handleAddToCart}>
            <span aria-live="polite">{justAdded ? t('pc.added') : t('product.addToCart')}</span>
          </Button>
        </div>
      ) : null}
    </Layout>
  )
}
