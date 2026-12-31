import { lazy, Suspense, useEffect, useLayoutEffect } from 'react'
import { MotionConfig } from 'framer-motion'
import { Route, Routes, useLocation } from 'react-router-dom'
import { Layout } from './components/layout/Layout'
import { StarLoader } from './components/ui/StarLoader'
import { Seo } from './components/seo/Seo'
import { buildOrganizationSchema, buildWebsiteSchema } from './seo/schema'
import { ROUTE_SEO } from './seo/pages'
import { normalizeRoutePath } from './seo/site'
import { useI18n } from './i18n/I18nContext'
import { LocaleRouter } from './i18n/LocaleRouter'
import { VisitTracker } from './components/analytics/VisitTracker'
import { PromotionalModal } from './components/promotions/PromotionalModal'


const Home = lazy(() => import('./pages/Home').then((m) => ({ default: m.Home })))
const ShopAllPage = lazy(() => import('./pages/ShopAllPage').then((m) => ({ default: m.ShopAllPage })))
const CollectionsPage = lazy(() => import('./pages/CollectionsPage').then((m) => ({ default: m.CollectionsPage })))
const CollectionDetailPage = lazy(
  () => import('./pages/CollectionDetailPage').then((m) => ({ default: m.CollectionDetailPage })),
)
const ProductPage = lazy(() => import('./pages/ProductPage').then((m) => ({ default: m.ProductPage })))
const CartPage = lazy(() => import('./pages/CartPage').then((m) => ({ default: m.CartPage })))
const WishlistPage = lazy(() => import('./pages/WishlistPage').then((m) => ({ default: m.WishlistPage })))
const CheckoutPage = lazy(() => import('./pages/CheckoutPage').then((m) => ({ default: m.CheckoutPage })))
const AboutPage = lazy(() => import('./pages/AboutPage').then((m) => ({ default: m.AboutPage })))
const ContactPage = lazy(() => import('./pages/ContactPage').then((m) => ({ default: m.ContactPage })))
const FaqPage = lazy(() => import('./pages/FaqPage').then((m) => ({ default: m.FaqPage })))
const FindYourScntPage = lazy(
  () => import('./pages/FindYourScntPage').then((m) => ({ default: m.FindYourScntPage })),
)
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })))
const RegisterPage = lazy(() => import('./pages/RegisterPage').then((m) => ({ default: m.RegisterPage })))
const VerifyEmailPage = lazy(
  () => import('./pages/VerifyEmailPage').then((m) => ({ default: m.VerifyEmailPage })),
)
const ForgotPasswordPage = lazy(() =>
  import('./pages/PasswordResetPages').then((m) => ({ default: m.ForgotPasswordPage })),
)
const ResetPasswordPage = lazy(() =>
  import('./pages/PasswordResetPages').then((m) => ({ default: m.ResetPasswordPage })),
)
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })))
const ProfileRewardsPage = lazy(() =>
  import('./pages/ProfileRewardsPage').then((m) => ({ default: m.ProfileRewardsPage })),
)
const ProfileDetailsPage = lazy(() =>
  import('./pages/ProfileDetailsPage').then((m) => ({ default: m.ProfileDetailsPage })),
)
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })))
const ReviewPage = lazy(() => import('./pages/ReviewPage').then((m) => ({ default: m.ReviewPage })))
const TermsPage = lazy(() => import('./pages/LegalPolicyPage').then((m) => ({ default: m.TermsPage })))
const RefundPolicyPage = lazy(() =>
  import('./pages/LegalPolicyPage').then((m) => ({ default: m.RefundPolicyPage })),
)
const PrivacyPolicyPage = lazy(() =>
  import('./pages/LegalPolicyPage').then((m) => ({ default: m.PrivacyPolicyPage })),
)
const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })))

function RouteSeo() {
  const location = useLocation()
  const { locale } = useI18n()
  // Older links and cached redirects still land on /shop/, so match without the trailing slash.
  const pathname = normalizeRoutePath(location.pathname)

  if (pathname.startsWith('/product/') || pathname.startsWith('/collections/')) return null

  const page = ROUTE_SEO[pathname] ?? {
    title: { en: 'SCNT.eg', ar: 'SCNT.eg' },
    description: { en: 'Explore SCNT.eg fragrances in Egypt.', ar: 'اكتشف عطور SCNT.eg في مصر.' },
    noindex: pathname !== '/',
  }

  return (
    <Seo
      title={page.title[locale]}
      description={page.description[locale]}
      path={pathname}
      noindex={Boolean(page.noindex)}
      jsonLd={[buildOrganizationSchema(), buildWebsiteSchema()]}
    />
  )
}

function ScrollToTop() {
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [pathname])

  return null
}

function RouteScrollLock() {
  const { pathname } = useLocation()
  const lockScroll = pathname === '/collections' || pathname.startsWith('/collections/')

  useLayoutEffect(() => {
    if (!lockScroll) return

    const { body, documentElement } = document
    const previousBodyOverflow = body.style.overflow
    const previousHtmlOverflow = documentElement.style.overflow
    const previousBodyOverscroll = body.style.overscrollBehavior
    const previousHtmlOverscroll = documentElement.style.overscrollBehavior

    body.style.overflow = 'hidden'
    documentElement.style.overflow = 'hidden'
    body.style.overscrollBehavior = 'none'
    documentElement.style.overscrollBehavior = 'none'

    return () => {
      body.style.overflow = previousBodyOverflow
      documentElement.style.overflow = previousHtmlOverflow
      body.style.overscrollBehavior = previousBodyOverscroll
      documentElement.style.overscrollBehavior = previousHtmlOverscroll
    }
  }, [lockScroll])

  return null
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <LocaleRouter>
        <ScrollToTop />
        <VisitTracker />
        <RouteScrollLock />
        <RouteSeo />
        <PromotionalModal />

        <Suspense
          fallback={
            <Layout hideFooter>
              <StarLoader className="min-h-[70svh] justify-center" label="Loading page" />
            </Layout>
          }
        >
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/shop" element={<ShopAllPage />} />
            <Route path="/shop/women" element={<ShopAllPage gender="female" />} />
            <Route path="/shop/men" element={<ShopAllPage gender="male" />} />
            <Route path="/collections" element={<CollectionsPage />} />
            <Route path="/collections/:id" element={<CollectionDetailPage />} />
            <Route path="/product/:id" element={<ProductPage />} />
            <Route path="/cart" element={<CartPage />} />
            <Route path="/wishlist" element={<WishlistPage />} />
            <Route path="/checkout" element={<CheckoutPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/faqs" element={<FaqPage />} />
            <Route path="/find-your-scnt" element={<FindYourScntPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/profile/rewards" element={<ProfileRewardsPage />} />
            <Route path="/profile/details" element={<ProfileDetailsPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/review" element={<ReviewPage />} />
            <Route path="/terms-of-service" element={<TermsPage />} />
            <Route path="/refund-policy" element={<RefundPolicyPage />} />
            <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </LocaleRouter>
    </MotionConfig>
  )
}
