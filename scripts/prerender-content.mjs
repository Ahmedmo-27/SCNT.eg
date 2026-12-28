import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const clientDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../client')

const esc = (value) =>
  String(value).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const p = (text) => `<p>${esc(text)}</p>`
const faqHtml = (items) => items.map((i) => `<h3>${esc(i.question)}</h3>${p(i.answer)}`).join('')

// Fades in only when the app is slow to start, so fast visits never see it flash.
const STYLE = `<style>.pre{max-width:44rem;margin:0 auto;padding:4rem 1.25rem;line-height:1.6;animation:pre .3s 4s both}.pre :is(h1,h2){font-family:'Cormorant Garamond',serif;font-size:1.75rem;margin-top:1.5rem}.pre h3{font-weight:500;margin-top:1rem}.pre a{text-decoration:underline}@keyframes pre{from{opacity:0}}</style>`

// Words that the app has no copy for, because only these plain pages use them.
const LABELS = {
  en: {
    fragrances: 'Fragrances',
    inspiredBy: 'inspired by',
    by: (format) => `${format} by SCNT.eg.`,
    returns: 'Returns',
    moreFrom: 'More from',
    instagram: '@scnt.eg on Instagram',
    refund: 'Refund Policy',
    comma: ', ',
    price: (amount) => `EGP ${amount}`,
    nav: ['Shop', "Women's perfumes", "Men's perfumes", 'Collections', 'Find your SCNT', 'About', 'FAQs', 'Refund policy', 'Contact'],
  },
  ar: {
    fragrances: 'العطور',
    inspiredBy: 'مستوحى من',
    by: () => 'أو دو بارفام من SCNT.eg.',
    returns: 'الاسترجاع',
    moreFrom: 'المزيد من',
    instagram: '@scnt.eg على إنستغرام',
    refund: 'سياسة الاسترجاع',
    comma: '، ',
    price: (amount) => `${amount} جنيه`,
    nav: ['المتجر', 'عطور نسائية', 'عطور رجالية', 'المجموعات', 'اعثر على عطرك', 'من نحن', 'الأسئلة الشائعة', 'سياسة الاسترجاع', 'تواصل'],
  },
}

/**
 * AI crawlers do not run JavaScript, so this gives each page its text and schema as plain HTML.
 * It reads the app's own copy and schema builders. React replaces the text when it mounts.
 */
export async function loadPageContent({ collections: rawCollections, products: rawProducts }) {
  const vite = await createServer({
    root: clientDir,
    configFile: false,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  const modules = {}
  try {
    for (const [name, file] of Object.entries({
      schema: 'seo/schema',
      mappers: 'lib/catalogMappers',
      answers: 'seo/productAnswers',
      seo: 'seo/pages',
      site: 'seo/site',
      paths: 'i18n/localePath',
      copy: 'i18n/translations/index',
    })) {
      modules[name] = await vite.ssrLoadModule(`/src/${file}.ts`)
    }
  } finally {
    await vite.close()
  }

  // The app falls back to English when Arabic copy is missing; an indexed Arabic page must not.
  for (const item of [...rawCollections, ...rawProducts]) {
    if (!item.translations?.ar) throw new Error(`Missing Arabic copy: ${item.slug}`)
  }
  const pages = Object.fromEntries(
    ['en', 'ar'].map((locale) => [locale, buildPages(locale, modules, rawCollections, rawProducts)]),
  )
  return (route, locale) => pages[locale](route)
}

function buildPages(locale, { schema, mappers, answers, seo, site, paths, copy }, rawCollections, rawProducts) {
  const messages = copy.translations[locale]
  const label = LABELS[locale]
  const link = (href, text) => `<a href="${esc(paths.localizePath(href, locale))}">${esc(text)}</a>`
  const t = (key, vars = {}) => {
    if (!messages[key]) throw new Error(`Missing ${locale} copy: ${key}`)
    return Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{{${k}}}`, String(v)), messages[key])
  }
  const collections = rawCollections.map((c) => mappers.mapApiCollectionToSummary(c, locale))
  const products = rawProducts.map((raw) =>
    mappers.mapApiProductToSummary(
      { ...raw, collection: rawCollections.find((c) => c.slug === raw.collectionSlug) },
      locale,
    ),
  )
  const faqs = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ question: t(`faq.q${n}`), answer: t(`faq.a${n}`) }))

  const productList = (items) =>
    `<ul>${items
      .map((x) => {
        const prices = x.sizes.map((s) => `${s.label} ${label.price(s.price)}`).join(label.comma)
        return `<li>${link(`/product/${x.id}`, x.name)}: ${label.inspiredBy} ${esc(x.inspiredBy)}. ${esc(x.vibeSentence)} ${esc(prices)}.</li>`
      })
      .join('')}</ul>`
  const collectionList = `<ul>${collections
    .map((c) => `<li>${link(`/collections/${c.id}`, c.name)}: ${esc(c.tagline)}</li>`)
    .join('')}</ul>`
  const contact = `<p>${link('mailto:support@scnt-eg.me', 'support@scnt-eg.me')} · ${link('https://www.instagram.com/scnt.eg/', label.instagram)}</p>`

  const genderPage = (gender) => ({
    html: `<h1>${esc(t(`home.gender.${gender}Title`))}</h1>${p(t(`home.gender.${gender}Sub`))}${productList(products.filter((x) => x.gender === gender))}`,
  })

  const pages = {
    '/': () => ({
      html: `<h1>${esc(`${t('hero.badge')}: ${t('hero.title1')} ${t('hero.title2')}`)}</h1>${p(t('hero.body'))}${p(t('hero.offer'))}<h2>${esc(t('home.fc.title'))}</h2>${collectionList}<h2>${label.fragrances}</h2>${productList(products)}<h2>${esc(t('home.circle.title'))}</h2>${p(t('home.circle.body'))}${p(t('home.circle.terms'))}<h2>${esc(t('home.hiw.title'))}</h2>${[1, 2, 3].map((n) => p(t(`home.hiw.step${n}b`))).join('')}`,
    }),
    '/shop': () => ({ html: `<h1>${esc(t('shop.title'))}</h1>${p(t('shop.sub'))}${productList(products)}` }),
    '/shop/women': () => genderPage('female'),
    '/shop/men': () => genderPage('male'),
    '/collections': () => ({
      html: `<h1>${esc(t('collections.title'))}</h1>${p(t('collections.sub'))}${collectionList}`,
    }),
    '/about': () => ({
      html: `<h1>${esc(t('about.title'))}</h1>${p(t('about.p1'))}${p(t('about.p2'))}<h2>${esc(t('about.missionTitle'))}</h2>${p(t('about.missionBody'))}<h2>${esc(t('about.philoTitle'))}</h2>${p(t('about.philoBody'))}`,
    }),
    '/contact': () => ({ html: `<h1>${esc(t('contact.title'))}</h1>${p(t('contact.sub'))}${contact}` }),
    '/faqs': () => ({
      html: `<h1>${esc(t('faq.title'))}</h1>${faqHtml(faqs)}`,
      jsonLd: [schema.buildFaqSchema(faqs)],
    }),
    '/refund-policy': (route) => ({
      html: `<h1>${label.refund}</h1>${p(route.description)}${p(t('faq.a4'))}${contact}`,
    }),
  }
  for (const c of collections) {
    const path = `/collections/${c.id}`
    pages[path] = () => ({
      html: `<h1>${esc(c.name)}</h1>${p(c.tagline)}${p(c.worldIntro)}${productList(products.filter((x) => x.collection === c.id))}`,
      jsonLd: [
        schema.buildBreadcrumbSchema([
          { name: t('product.breadcrumb.home'), path: '/' },
          { name: t('product.breadcrumb.collections'), path: '/collections' },
          { name: c.name, path },
        ], locale),
      ],
    })
  }
  for (const x of products) {
    const c = collections.find((item) => item.id === x.collection)
    const path = `/product/${x.id}`
    pages[path] = (route) => {
      const items = answers.buildProductAnswers(x, c.name, t, locale)
      const productSchema = schema.buildProductSchema({
        product: x,
        collectionName: c.name,
        description: route.description,
        image: x.galleryImages[0],
        path,
        locale,
      })
      // Stock and the database id are not known at build time; the live page adds them.
      delete productSchema.sku
      for (const offer of productSchema.offers) delete offer.availability
      return {
        html: `<h1>${esc(x.name)}</h1>${p(`${label.by(x.format)} ${x.vibeSentence} ${x.emotionalStory}`.trim())}${faqHtml(items)}<h2>${label.returns}</h2>${p(t('home.hiw.step3b'))}<p>${label.moreFrom} ${link(`/collections/${c.id}`, c.name)}</p>`,
        jsonLd: [
          schema.buildBreadcrumbSchema([
            { name: t('product.breadcrumb.home'), path: '/' },
            { name: t('product.breadcrumb.collections'), path: '/collections' },
            { name: c.name, path: `/collections/${c.id}` },
            { name: x.name, path },
          ], locale),
          productSchema,
          schema.buildFaqSchema(items),
        ],
      }
    }
  }

  const nav = `<nav>${['/shop', '/shop/women', '/shop/men', '/collections', '/find-your-scnt', '/about', '/faqs', '/refund-policy', '/contact']
    .map((href, i) => link(href, label.nav[i]))
    .join(' · ')}</nav>`

  // English titles live in prerender-meta.mjs; Arabic ones come from the app.
  const arabicMeta = (path) => {
    const product = products.find((x) => path === `/product/${x.id}`)
    const collection = collections.find((c) => path === `/collections/${c.id}`)
    const { title, description } = product
      ? seo.productSeo(product, 'ar')
      : collection
        ? seo.collectionSeo(collection, 'ar')
        : { title: seo.ROUTE_SEO[path].title.ar, description: seo.ROUTE_SEO[path].description.ar }
    return { title: site.truncateText(site.titleWithBrand(title, 'ar'), 65), description }
  }

  return (englishRoute) => {
    const route = locale === 'ar' ? { ...englishRoute, ...arabicMeta(englishRoute.path) } : englishRoute
    const { html, jsonLd = [] } = pages[route.path]?.(route) ?? {
      html: `<h1>${esc(route.title.split(' | ')[0])}</h1>${p(route.description)}`,
    }
    // Same attributes as Seo.tsx, which removes these before adding its own.
    const scripts = [schema.buildOrganizationSchema(), schema.buildWebsiteSchema(), ...jsonLd]
      .map(
        (entry) =>
          `<script type="application/ld+json" data-scnt-seo="true" data-scnt-seo-jsonld="true">${JSON.stringify(entry).replace(/</g, '\\u003c')}</script>`,
      )
      .join('\n')
    return { ...route, head: `${STYLE}\n${scripts}\n`, body: `<main class="pre">${html}${nav}</main>` }
  }
}
