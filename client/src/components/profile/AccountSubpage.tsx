import type { ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { useI18n } from '../../i18n/I18nContext'
import { getStoredAuthToken } from '../../lib/authStorage'
import { Layout } from '../layout/Layout'

/** A page under the account home. Signed-out visitors log in first, then come back to it. */
export function AccountSubpage({ title, className, children }: { title: string; className: string; children: ReactNode }) {
  const { t } = useI18n()
  const { pathname } = useLocation()
  if (!getStoredAuthToken()) return <Navigate to="/login" replace state={{ from: pathname }} />

  return (
    <Layout>
      <div className={`mx-auto px-5 py-12 sm:px-8 sm:py-16 ${className}`}>
        <Link to="/profile" className="inline-block py-2 text-sm text-scnt-text-muted underline underline-offset-4 hover:text-scnt-text">
          {t('profile.back')}
        </Link>
        <h1 className="mt-3 font-serif text-4xl text-scnt-text sm:text-5xl">{title}</h1>
        <div className="mt-8">{children}</div>
      </div>
    </Layout>
  )
}
