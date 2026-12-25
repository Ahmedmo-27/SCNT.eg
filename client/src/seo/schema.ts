import { localizePath } from '../i18n/localePath'
import type { Locale } from '../i18n/types'
import type { ProductSummary } from '../types/catalog'
import {
  absoluteUrl,
  getSiteOrigin,
  SITE_NAME,
  HOUSE_NAME,
  BRAND_TAGLINE,
  BRAND_ALIASES,
  DISAMBIGUATING_DESCRIPTION,
  OFFICIAL_INSTAGRAM_URL,
} from './site'

export type JsonLd = Record<string, unknown>

export type FaqItem = {
  question: string
  answer: string
}

export function buildOrganizationSchema(): JsonLd {
  const origin = getSiteOrigin()
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${origin}/#organization`,
    name: SITE_NAME,
    alternateName: [...BRAND_ALIASES],
    description: DISAMBIGUATING_DESCRIPTION,
    disambiguatingDescription: DISAMBIGUATING_DESCRIPTION,
    url: origin,
    logo: absoluteUrl('/SCNT.eg_Monogram.png'),
    image: absoluteUrl('/SCNT.eg_Monogram.png'),
    slogan: BRAND_TAGLINE,
    sameAs: [OFFICIAL_INSTAGRAM_URL],
    address: {
      '@type': 'PostalAddress',
      addressCountry: 'EG',
      addressLocality: 'Cairo',
    },
    brand: {
      '@type': 'Brand',
      '@id': `${origin}/#brand`,
      name: HOUSE_NAME,
      alternateName: SITE_NAME,
      url: origin,
      logo: absoluteUrl('/SCNT.eg_Monogram.png'),
      slogan: BRAND_TAGLINE,
    },
    knowsAbout: [
      'Inspired Perfumes',
      'Eau de Parfum',
      'Egyptian Perfume House',
      'Artisanal Perfumes',
      'The Executive Collection',
      'The Explorer Collection',
      'The Charmer Collection',
      'The Icon Collection',
    ],
  }
}

export function buildWebsiteSchema(): JsonLd {
  const origin = getSiteOrigin()
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${origin}/#website`,
    name: `${HOUSE_NAME} (${SITE_NAME})`,
    alternateName: [...BRAND_ALIASES],
    url: origin,
    publisher: {
      '@id': `${origin}/#organization`,
    },
    potentialAction: {
      '@type': 'SearchAction',
      target: `${origin}/shop?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  }
}

export function buildBreadcrumbSchema(
  items: Array<{ name: string; path: string }>,
  locale: Locale = 'en',
): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: absoluteUrl(localizePath(item.path, locale)),
    })),
  }
}

export function buildProductSchema(args: {
  product: ProductSummary
  collectionName: string
  description: string
  image: string
  path: string
  currency?: string
  locale?: Locale
}): JsonLd {
  const { product, collectionName, description, image, path, currency = 'EGP', locale = 'en' } = args
  const isAr = locale === 'ar'
  const list = (notes: string[]) => notes.join(isAr ? '، ' : ', ')
  const origin = getSiteOrigin()

  // Collect images and ensure all URLs are fully qualified absolute URLs
  const rawImages =
    product.galleryImages && product.galleryImages.length > 0
      ? product.galleryImages
      : [image || '/SCNT.eg_Monogram.png']
  const absoluteImages = rawImages.map((img) => absoluteUrl(img))

  const fullProductUrl = absoluteUrl(localizePath(path, locale))

  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description,
    image: absoluteImages,
    sku: product.apiId || product.id,
    brand: {
      '@type': 'Brand',
      '@id': `${origin}/#brand`,
      name: SITE_NAME,
      alternateName: HOUSE_NAME,
      url: origin,
    },
    category: `${isAr ? 'عطور' : 'Fragrance'} > ${collectionName}`,
    // One Offer per size: Google's merchant listings do not accept AggregateOffer.
    offers: product.sizes.map(({ size, label, price }) => ({
      '@type': 'Offer',
      name: `${product.name} ${isAr ? label : size}`,
      url: fullProductUrl,
      priceCurrency: currency,
      price,
      priceValidUntil: '2027-12-31',
      availability: `https://schema.org/${product.stock === 0 ? 'OutOfStock' : 'InStock'}`,
      itemCondition: 'https://schema.org/NewCondition',
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy',
        applicableCountry: 'EG',
        returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
        merchantReturnDays: 14,
        returnMethod: 'https://schema.org/ReturnByMail',
        returnFees: 'https://schema.org/FreeReturn',
        url: absoluteUrl(localizePath('/refund-policy', locale)),
      },
      shippingDetails: {
        '@type': 'OfferShippingDetails',
        shippingRate: {
          '@type': 'MonetaryAmount',
          value: 80,
          currency,
        },
        shippingDestination: {
          '@type': 'DefinedRegion',
          addressCountry: 'EG',
        },
        deliveryTime: {
          '@type': 'ShippingDeliveryTime',
          handlingTime: {
            '@type': 'QuantitativeValue',
            minValue: 1,
            maxValue: 2,
            unitCode: 'd',
          },
          transitTime: {
            '@type': 'QuantitativeValue',
            minValue: 1,
            maxValue: 3,
            unitCode: 'd',
          },
        },
      },
    })),
    additionalProperty: [
      {
        '@type': 'PropertyValue',
        name: isAr ? 'الجنس' : 'Gender',
        value: isAr ? (product.gender === 'female' ? 'نسائي' : 'رجالي') : product.gender,
      },
      {
        '@type': 'PropertyValue',
        name: isAr ? 'مقدمة العطر' : 'Top Notes',
        value: list(product.topNotes),
      },
      {
        '@type': 'PropertyValue',
        name: isAr ? 'قلب العطر' : 'Heart Notes',
        value: list(product.heartNotes),
      },
      {
        '@type': 'PropertyValue',
        name: isAr ? 'قاعدة العطر' : 'Base Notes',
        value: list(product.baseNotes),
      },
    ],
  }
}

export function buildFaqSchema(items: FaqItem[]): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  }
}
