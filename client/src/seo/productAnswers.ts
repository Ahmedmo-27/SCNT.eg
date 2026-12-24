import type { Locale } from '../i18n/types'
import { formatEgp } from '../lib/formatEgp'
import { FREE_SHIPPING_MIN_EGP, SHIPPING_FEE_EGP } from '../lib/shipping'
import type { ProductSummary } from '../types/catalog'
import type { FaqItem } from './schema'

type TFn = (key: string, vars?: Record<string, string | number>) => string

/** Shown on the product page, in its FAQ schema, and in the prerendered HTML that AI crawlers read. */
export function buildProductAnswers(
  product: ProductSummary,
  collectionName: string,
  t: TFn,
  locale: Locale,
): FaqItem[] {
  const isAr = locale === 'ar'
  const { name } = product
  const female = product.gender === 'female'
  const prices = product.sizes.map((s) => `${s.label}: ${formatEgp(s.price, locale)}`).join(isAr ? '، ' : ', ')
  const fee = formatEgp(SHIPPING_FEE_EGP, locale)
  const min = formatEgp(FREE_SHIPPING_MIN_EGP, locale)

  return [
    {
      question: t('product.faq.inspiredQuestion', { name }),
      answer: t('product.faq.inspiredAnswer', { name, fragrance: product.inspiredBy }),
    },
    {
      question: isAr ? `لمن يناسب عطر ${name}؟` : `Who is ${name} best for?`,
      answer: isAr
        ? `${name} عطر ${female ? 'نسائي' : 'رجالي'} من مجموعة ${collectionName} من SCNT.eg. ${product.vibeSentence}`
        : `${name} is a ${female ? "women's" : "men's"} fragrance from ${collectionName} collection by SCNT.eg. ${product.vibeSentence}`,
    },
    {
      question: isAr ? `ما هي النوتات العطرية الأساسية في ${name}؟` : `What are the main notes in ${name}?`,
      answer: isAr
        ? `مقدمة العطر: ${product.topNotes.join('، ')}. قلب العطر: ${product.heartNotes.join('، ')}. قاعدة العطر: ${product.baseNotes.join('، ')}.`
        : `Top notes: ${product.topNotes.join(', ')}. Heart notes: ${product.heartNotes.join(', ')}. Base notes: ${product.baseNotes.join(', ')}.`,
    },
    {
      question: isAr ? `كم سعر ${name} وكيف أشتريه في مصر؟` : `How much is ${name} and how do I buy it in Egypt?`,
      answer: isAr
        ? `${prices}. اطلبه من scnt-eg.me وادفع نقداً عند الاستلام. التوصيل ${fee} لأي مكان في مصر، ومجاني داخل القاهرة للطلبات بقيمة ${min} أو أكثر.`
        : `${prices}. Order it at scnt-eg.me and pay cash on delivery. Delivery is ${fee} anywhere in Egypt, and free in Cairo on orders of ${min} or more.`,
    },
  ]
}
