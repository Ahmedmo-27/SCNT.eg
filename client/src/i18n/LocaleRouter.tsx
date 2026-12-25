import { useMemo, type ReactNode } from 'react'
import {
  parsePath,
  UNSAFE_createBrowserHistory as createBrowserHistory,
  unstable_HistoryRouter as HistoryRouter,
  type HistoryRouterProps,
  type To,
} from 'react-router-dom'
import { useI18n } from './I18nContext'
import { localizePath, stripLocale } from './localePath'
import type { Locale } from './types'

type History = HistoryRouterProps['history']

const browser = createBrowserHistory({ v5Compat: true })

function createLocaleHistory(locale: Locale): History {
  const localize = (to: To) => {
    const path = typeof to === 'string' ? parsePath(to) : to
    return path.pathname ? { ...path, pathname: localizePath(path.pathname, locale) } : path
  }
  const strip = (location: History['location']) => ({ ...location, pathname: stripLocale(location.pathname) })

  return {
    get action() {
      return browser.action
    },
    get location() {
      return strip(browser.location)
    },
    createHref: (to) => browser.createHref(localize(to)),
    createURL: (to) => browser.createURL(localize(to)),
    encodeLocation: (to) => browser.encodeLocation(to),
    push: (to, state) => browser.push(localize(to), state),
    replace: (to, state) => browser.replace(localize(to), state),
    go: (delta) => browser.go(delta),
    listen: (listener) => browser.listen((update) => listener({ ...update, location: strip(update.location) })),
  }
}

/**
 * Adds and removes `/ar` at the address bar, so every route, link and `useLocation` in the app uses plain paths.
 * A `basename` would also move the cart, checkout and account pages, and cannot change without a reload.
 */
export function LocaleRouter({ children }: { children: ReactNode }) {
  const { locale } = useI18n()
  // A new history per language makes every link render its new address.
  const history = useMemo(() => createLocaleHistory(locale), [locale])
  return <HistoryRouter history={history}>{children}</HistoryRouter>
}
