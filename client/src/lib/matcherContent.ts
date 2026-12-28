import { matcherAr } from '../data/scntMatcherAr.ts'
import { HER_OPTION_COPY, scntMatcherData } from '../data/scntMatcherData.ts'
import type { EventOption } from '../data/scntMatcherData'
import type { Locale } from '../i18n/types'

/** The matcher's scents, categories and scenes in one language, with the women's options filled in for each scene. */
export function matcherContent(locale: Locale) {
  const ar = locale === 'ar' ? matcherAr : null
  const { fragranceCatalogue, macroCategories, events } = scntMatcherData

  return {
    fragrances: Object.fromEntries(
      Object.entries(fragranceCatalogue).map(([id, f]) => [id, { ...f, ...ar?.fragrances[id] }]),
    ),
    categories: macroCategories.map((c) => ({ ...c, ...ar?.categories[c.id] })),
    events: events.map((e) => {
      const text = ar?.events[e.eventId]
      const him = (option: EventOption, copy?: [string, string, string]): EventOption =>
        copy ? { ...option, buttonLabel: copy[0], vibeTag: copy[1], pitch: copy[2] } : option
      const her = (fragranceId: keyof typeof HER_OPTION_COPY, pitch: string): EventOption => ({
        fragranceId,
        pitch,
        ...HER_OPTION_COPY[fragranceId],
        ...ar?.her[fragranceId],
      })
      const o = e.herOverride
      return {
        id: e.eventId,
        categoryId: e.categoryId,
        title: text?.title ?? e.title,
        prompt: text?.prompt ?? e.conciergePrompt,
        for_him: { a: him(e.optionA, text?.a), b: him(e.optionB, text?.b) },
        for_her: {
          a: her(o.optionAFragranceId, text?.her[0] ?? o.optionAPitch),
          b: her(o.optionBFragranceId, text?.her[1] ?? o.optionBPitch),
        },
      }
    }),
  }
}

export type MatcherResult = { eventId: string; audience: 'for_him' | 'for_her'; side: 'a' | 'b' }

/** A matcher result as it appears in the address bar, such as `ev-01-gym.her.a`. */
export const encodeMatch = (r: MatcherResult) => `${r.eventId}.${r.audience === 'for_her' ? 'her' : 'him'}.${r.side}`

export function decodeMatch(code: string | null): MatcherResult | null {
  const [, eventId, audience, side] = code?.match(/^([\w-]+)\.(him|her)\.([ab])$/) ?? []
  if (!scntMatcherData.events.some((e) => e.eventId === eventId)) return null
  return { eventId, audience: audience === 'her' ? 'for_her' : 'for_him', side: side as 'a' | 'b' }
}
