import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const clientDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../client')

const esc = (value) =>
  String(value).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const p = (text) => `<p>${esc(text)}</p>`
const link = (href, text) => `<a href="${esc(href)}">${esc(text)}</a>`
const faqHtml = (items) => items.map((i) => `<h3>${esc(i.question)}</h3>${p(i.answer)}`).join('')

// Fades in only when the app is slow to start, so fast visits never see it flash.
const STYLE = `<style>.pre{max-width:44rem;margin:0 auto;padding:4rem 1.25rem;line-height:1.6;animation:pre .3s 1.5s both}.pre :is(h1,h2){font-family:'Cormorant Garamond',serif;font-size:1.75rem;margin-top:1.5rem}.pre h3{font-weight:500;margin-top:1rem}.pre a{text-decoration:underline}@keyframes pre{from{opacity:0}}</style>`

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
  let schema, mappers, answers, en
  try {
    schema = await vite.ssrLoadModule('/src/seo/schema.ts')
    mappers = await vite.ssrLoadModule('/src/lib/catalogMappers.ts')
    answers = await vite.ssrLoadModule('/src/seo/productAnswers.ts')
    en = (await vite.ssrLoadModule('/src/i18n/translations/index.ts')).translations.en
  } finally {
    await vite.close()
  }

  const t = (key, vars = {}) => {
    if (!en[key]) throw new Error(`Missing copy: ${key}`)
    return Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{{${k}}}`, String(v)), en[key])
  }
  const collections = rawCollections.map((c) => mappers.mapApiCollectionToSummary(c))
  const products = rawProducts.map((raw) =>
    mappers.mapApiProductToSummary({ ...raw, collection: rawCollections.find((c) => c.slug === raw.collectionSlug) }),
  )
  const faqs = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ question: t(`faq.q${n}`), answer: t(`faq.a${n}`) }))

  const productList = (items) =>
    `<ul>${items
      .map((x) => {
        const prices = x.sizes.map((s) => `${s.label} EGP ${s.price}`).join(', ')
        return `<li>${link(`/product/${x.id}`, x.name)}: inspired by ${esc(x.inspiredBy)}. ${esc(x.vibeSentence)} ${esc(prices)}.</li>`
      })
      .join('')}</ul>`
  const collectionList = `<ul>${collections
    .map((c) => `<li>${link(`/collections/${c.id}`, c.name)}: ${esc(c.tagline)}</li>`)
    .join('')}</ul>`
  const contact = `<p>${link('mailto:support@scnt-eg.me', 'support@scnt-eg.me')} · ${link('https://www.instagram.com/scnt.eg/', '@scnt.eg on Instagram')}</p>`

  const pages = {
    '/': () => ({
      html: `<h1>${esc(`${t('hero.badge')}: ${t('hero.title1')} ${t('hero.title2')}`)}</h1>${p(t('hero.body'))}<h2>${esc(t('home.fc.title'))}</h2>${collectionList}<h2>Fragrances</h2>${productList(products)}<h2>${esc(t('home.hiw.title'))}</h2>${[1, 2, 3].map((n) => p(t(`home.hiw.step${n}b`))).join('')}`,
    }),
    '/shop': () => ({ html: `<h1>${esc(t('shop.title'))}</h1>${p(t('shop.sub'))}${productList(products)}` }),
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
      html: `<h1>Refund Policy</h1>${p(route.description)}${p(t('faq.a4'))}${contact}`,
    }),
  }
  for (const c of collections) {
    const path = `/collections/${c.id}`
    pages[path] = () => ({
      html: `<h1>${esc(c.name)}</h1>${p(c.tagline)}${p(c.worldIntro)}${productList(products.filter((x) => x.collection === c.id))}`,
      jsonLd: [
        schema.buildBreadcrumbSchema([
          { name: 'Home', path: '/' },
          { name: 'Collections', path: '/collections' },
          { name: c.name, path },
        ]),
      ],
    })
  }
  for (const x of products) {
    const c = collections.find((item) => item.id === x.collection)
    const path = `/product/${x.id}`
    pages[path] = (route) => {
      const items = answers.buildProductAnswers(x, c.name, t, 'en')
      const productSchema = schema.buildProductSchema({
        product: x,
        collectionName: c.name,
        description: route.description,
        image: x.galleryImages[0],
        path,
      })
      // Stock and the database id are not known at build time; the live page adds them.
      delete productSchema.sku
      for (const offer of productSchema.offers) delete offer.availability
      return {
        html: `<h1>${esc(x.name)}</h1>${p(`${x.format} by SCNT.eg. ${x.emotionalStory}`)}${faqHtml(items)}<h2>Returns</h2>${p(t('home.hiw.step3b'))}<p>More from ${link(`/collections/${c.id}`, c.name)}</p>`,
        jsonLd: [
          schema.buildBreadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'Collections', path: '/collections' },
            { name: c.name, path: `/collections/${c.id}` },
            { name: x.name, path },
          ]),
          productSchema,
          schema.buildFaqSchema(items),
        ],
      }
    }
  }

  const nav = `<nav>${[
    ['/shop', 'Shop'],
    ['/collections', 'Collections'],
    ['/find-your-scnt', 'Find your SCNT'],
    ['/about', 'About'],
    ['/faqs', 'FAQs'],
    ['/refund-policy', 'Refund policy'],
    ['/contact', 'Contact'],
  ]
    .map(([href, text]) => link(href, text))
    .join(' · ')}</nav>`

  return (route) => {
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
    return { head: `${STYLE}\n${scripts}\n`, body: `<main class="pre">${html}${nav}</main>` }
  }
}
