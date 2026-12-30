import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { CatalogProvider } from './context/CatalogContext'
import { I18nProvider } from './i18n/I18nContext'
import { captureReferral } from './lib/referral'
import './index.css'
import App from './App.tsx'

// Before the router starts, because its language redirects can drop the query.
captureReferral()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <CatalogProvider>
        <App />
      </CatalogProvider>
    </I18nProvider>
  </StrictMode>,
)

// An older version of the site kept files in the browser forever. Remove that from returning visitors.
if ('serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations().then((all) => all.forEach((r) => r.unregister())).catch(() => {})
  if ('caches' in window) void caches.delete('scnt-assets-v1').catch(() => {})
}
