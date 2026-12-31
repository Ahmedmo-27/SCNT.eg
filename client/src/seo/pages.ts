import type { Locale } from '../i18n/types'
import type { CollectionSummary, ProductSummary } from '../types/catalog'

type PageSeo = { title: string; description: string }

/** Titles and descriptions for pages with a fixed address. The prerendered Arabic pages use them too. */
export const ROUTE_SEO: Record<
  string,
  { title: Record<Locale, string>; description: Record<Locale, string>; noindex?: boolean }
> = {
  '/': {
    title: { en: 'House of SCNT | SCNT.eg Fragrances', ar: 'عطور SCNT.eg' },
    description: {
      en: 'Perfumes inspired by scents you already love, from House of SCNT (SCNT.eg) in Cairo. Two free 3ml testers in every package.',
      ar: 'عطور مستوحاة من روائح تحبها، من SCNT.eg في القاهرة. عينتان مجانيتان ٣ مل في كل عبوة.',
    },
  },
  '/shop': {
    title: { en: 'Shop Perfumes Online Egypt', ar: 'تسوق العطور أونلاين في مصر' },
    description: {
      en: 'Explore SCNT.eg perfumes by collection, notes, and style. Find long-lasting fragrances crafted for modern Egyptian lifestyles.',
      ar: 'استكشف عطور SCNT.eg حسب المجموعة والمكونات والأسلوب. اعثر على عطور ثابتة تناسب أسلوب الحياة العصري في مصر.',
    },
  },
  '/shop/women': {
    title: { en: "Women's Perfumes in Egypt", ar: 'عطور نسائية في مصر' },
    description: {
      en: "Women's perfumes by SCNT.eg, inspired by scents you already love. Bright florals and warm ambers, delivered across Egypt with two free testers.",
      ar: 'عطور نسائية من SCNT.eg مستوحاة من روائح تحبها. زهور مشرقة وعنبر دافئ، مع توصيل لكل مصر وعينتين مجانيتين.',
    },
  },
  '/shop/men': {
    title: { en: "Men's Perfumes in Egypt", ar: 'عطور رجالية في مصر' },
    description: {
      en: "Men's perfumes by SCNT.eg, inspired by scents you already love. Crisp woods and clean musks, delivered across Egypt with two free testers.",
      ar: 'عطور رجالية من SCNT.eg مستوحاة من روائح تحبها. أخشاب نقية ومسك نظيف، مع توصيل لكل مصر وعينتين مجانيتين.',
    },
  },
  '/collections': {
    title: { en: 'Fragrance Collections', ar: 'مجموعات العطور' },
    description: {
      en: 'Discover the SCNT.eg fragrance collections and explore scent families designed around mood, identity, and everyday rituals.',
      ar: 'تعرف على مجموعات SCNT.eg واستكشف عائلات عطرية مصممة حول المزاج والهوية والروتين اليومي.',
    },
  },
  '/find-your-scnt': {
    title: { en: 'Find Your SCNT', ar: 'اعثر على عطرك' },
    description: {
      en: 'Discover your signature fragrance with SCNT.eg Matcher. Match your persona, occasion, and scent notes in Egypt.',
      ar: 'استخدم أداة SCNT.eg لاختيار العطر الأنسب لشخصيتك حسب النوتات والأسلوب والمناسبة.',
    },
  },
  '/about': {
    title: { en: 'About SCNT.eg', ar: 'عن SCNT.eg' },
    description: {
      en: 'The story behind SCNT.eg: perfumes made in Egypt, inspired by well-known scents, with free testers so you can be sure.',
      ar: 'قصة SCNT.eg: عطور من مصر مستوحاة من روائح معروفة، مع عينات مجانية لتختار وأنت متأكد.',
    },
  },
  '/contact': {
    title: { en: 'Contact and Help', ar: 'التواصل والمساعدة' },
    description: {
      en: 'Get help with SCNT.eg orders, delivery, returns, rewards and choosing a scent, or send us a message. We reply within 24 hours.',
      ar: 'مساعدة في طلبات SCNT.eg والتوصيل والإرجاع والمكافآت واختيار العطر، أو أرسل لنا رسالة. نرد خلال ٢٤ ساعة.',
    },
  },
  '/faqs': {
    title: { en: 'Frequently asked questions', ar: 'الأسئلة الشائعة' },
    description: {
      en: 'Frequently asked questions about House of SCNT (SCNT.eg) fragrances, shipping in Egypt, return policy, and authenticity.',
      ar: 'الأسئلة الشائعة حول عطور دار SCNT.eg، الشحن في مصر، سياسة الاسترجاع، والأصالة.',
    },
  },
  '/terms-of-service': {
    title: { en: 'Terms of Service', ar: 'شروط الاستخدام' },
    description: {
      en: 'Read the SCNT.eg terms of service covering orders, payments, account use, and the rights and responsibilities of customers.',
      ar: 'اقرأ شروط استخدام SCNT.eg التي تغطي الطلبات والدفع واستخدام الحساب وحقوق ومسؤوليات العملاء.',
    },
  },
  '/refund-policy': {
    title: { en: 'Refund Policy', ar: 'سياسة الاسترجاع' },
    description: {
      en: 'Learn SCNT.eg refund terms, return conditions, and how eligible products are reviewed and credited.',
      ar: 'تعرف على شروط استرجاع SCNT.eg وظروف الإرجاع وكيفية مراجعة المنتجات المؤهلة واسترداد قيمتها.',
    },
  },
  '/privacy-policy': {
    title: { en: 'Privacy Policy', ar: 'سياسة الخصوصية' },
    description: {
      en: 'Understand how SCNT.eg collects, uses, and protects personal information when you visit and shop on our website.',
      ar: 'افهم كيف تجمع SCNT.eg المعلومات الشخصية وتستخدمها وتحميها عند زيارة الموقع والتسوق فيه.',
    },
  },
  '/cart': {
    title: { en: 'Your Cart', ar: 'سلتك' },
    description: { en: 'Review your selected SCNT.eg fragrances before checkout.', ar: 'راجع اختياراتك قبل إتمام الطلب.' },
    noindex: true,
  },
  '/checkout': {
    title: { en: 'Checkout', ar: 'الدفع' },
    description: { en: 'Secure checkout for your SCNT.eg fragrance order.', ar: 'إتمام آمن لطلبك من SCNT.eg.' },
    noindex: true,
  },
  '/wishlist': {
    title: { en: 'Your Wishlist', ar: 'المفضلة' },
    description: { en: 'Save your favorite SCNT.eg fragrances for later.', ar: 'احفظ عطورك المفضلة للعودة إليها لاحقاً.' },
    noindex: true,
  },
  '/login': {
    title: { en: 'Login', ar: 'تسجيل الدخول' },
    description: { en: 'Sign in to your SCNT.eg account.', ar: 'سجّل الدخول إلى حسابك في SCNT.eg.' },
    noindex: true,
  },
  '/register': {
    title: { en: 'Create Account', ar: 'إنشاء حساب' },
    description: { en: 'Create your SCNT.eg account to manage orders and wishlist.', ar: 'أنشئ حسابك لإدارة الطلبات والمفضلة.' },
    noindex: true,
  },
  '/verify-email': {
    title: { en: 'Verify Email', ar: 'تأكيد البريد الإلكتروني' },
    description: { en: 'Verify your email to secure your SCNT.eg account.', ar: 'أكّد بريدك لحماية حسابك.' },
    noindex: true,
  },
  '/forgot-password': {
    title: { en: 'Forgot Password', ar: 'نسيت كلمة المرور' },
    description: { en: 'Get a link to reset your SCNT.eg password.', ar: 'احصل على رابط لإعادة تعيين كلمة المرور.' },
    noindex: true,
  },
  '/reset-password': {
    title: { en: 'Reset Password', ar: 'إعادة تعيين كلمة المرور' },
    description: { en: 'Choose a new password for your SCNT.eg account.', ar: 'اختر كلمة مرور جديدة لحسابك.' },
    noindex: true,
  },
  '/profile': {
    title: { en: 'My Profile', ar: 'حسابي' },
    description: { en: 'Manage your SCNT.eg account profile and preferences.', ar: 'أدر بيانات حسابك وتفضيلاتك.' },
    noindex: true,
  },
  '/profile/rewards': {
    title: { en: 'My Rewards', ar: 'مكافآتي' },
    description: { en: 'Your SCNT Circle points, rewards and referral code.', ar: 'نقاطك ومكافآتك وكود الإحالة في SCNT Circle.' },
    noindex: true,
  },
  '/profile/details': {
    title: { en: 'Personal Info', ar: 'بياناتي الشخصية' },
    description: { en: 'Edit your contact details and delivery address.', ar: 'عدّل بيانات التواصل وعنوان التوصيل.' },
    noindex: true,
  },
  '/admin': {
    title: { en: 'Admin', ar: 'لوحة الإدارة' },
    description: { en: 'SCNT.eg administration panel.', ar: 'لوحة إدارة SCNT.eg.' },
    noindex: true,
  },
  '/review': {
    title: { en: 'Submit a Review', ar: 'أضف تقييماً' },
    description: { en: 'Share your thoughts about SCNT.eg fragrances and rate the products you love.', ar: 'شارك آراءك حول عطور SCNT.eg والمنتجات التي تحبها.' },
    noindex: true,
  },
}

export function productSeo(product: ProductSummary, locale: Locale): PageSeo {
  const { name, inspiredBy, topNotes, heartNotes, baseNotes } = product
  return locale === 'ar'
    ? {
        title: `عطر ${name} في مصر`,
        description: `${name} من SCNT.eg. مستوحى من ${inspiredBy}. مقدمة العطر: ${topNotes.join('، ')}. قلب العطر: ${heartNotes.join('، ')}. قاعدة العطر: ${baseNotes.join('، ')}.`,
      }
    : {
        title: `${name} Perfume in Egypt`,
        description: `${name} by SCNT.eg. Inspired by ${inspiredBy}. Top notes: ${topNotes.join(', ')}. Heart notes: ${heartNotes.join(', ')}. Base notes: ${baseNotes.join(', ')}.`,
      }
}

export function collectionSeo(collection: CollectionSummary, locale: Locale): PageSeo {
  const { name, tagline } = collection
  return locale === 'ar'
    ? {
        title: `مجموعة عطور ${name}`,
        description: `${name} من SCNT.eg. ${tagline} اكتشف عطور المجموعة ونوتاتها والشخصية التي تعبّر عنها كل رائحة في مصر.`,
      }
    : {
        title: `${name} Fragrance Collection`,
        description: `${name} by SCNT.eg. ${tagline} Explore signature perfumes, scent notes, and identity-led fragrance stories in Egypt.`,
      }
}
