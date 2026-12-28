import type { QuizBlueprintQuestion } from '../data/findYourScntBlueprint'
import type { CollectionId } from '../types/catalog'

/** How long the "finding your scent" screen stays up before a result. */
export const MATCHING_MS = 1200

type Scent = { id: string; collection: string; gender: string }

/** The free second tester: a scent of the same gender from the best-ranked other collection, never the matched one. */
export function pickTester<T extends Scent>(products: T[], matched: T, rankedCollectionIds: readonly string[]): T {
  const others = products.filter((p) => p.gender === matched.gender && p.id !== matched.id)
  for (const id of rankedCollectionIds) {
    if (id === matched.collection) continue
    const tester = others.find((p) => p.collection === id)
    if (tester) return tester
  }
  return others[0] ?? matched
}

/** The warmer, sweeter scent of each collection. The other one is the crisper, drier choice. */
const WARM_SCENTS = ['amber-rush', 'cobalt-drive', 'golden-bloom', 'tropical-drift']

/** Of the scents in the matched collection, the one that suits the answers given for the other three. */
export function pickScent<T extends Scent>(candidates: T[], picks: Record<CollectionId, number>): T {
  const matched = candidates[0].collection
  // The matched collection is left out, so its warm or crisp partner stands alone against two and counts double.
  const side = (a: CollectionId, b: CollectionId) =>
    a === matched ? 2 * picks[b] : b === matched ? 2 * picks[a] : picks[a] + picks[b]
  const warm = side('charmer', 'icon') > side('executive', 'explorer')
  return candidates.find((p) => WARM_SCENTS.includes(p.id) === warm) ?? candidates[0]
}

export type QuizAnswers = {
  mode: 'express' | 'full'
  gender: 'male' | 'female'
  selections: Record<string, string>
}

/** Answers as a short code for the address bar, such as `fm12340000`: mode, gender, then one digit per question. */
export function encodeAnswers({ mode, gender, selections }: QuizAnswers, blueprint: QuizBlueprintQuestion[]): string {
  const digits = blueprint.map((q) => q.choices.findIndex((c) => c.id === selections[q.id]) + 1)
  return `${mode[0]}${gender[0]}${digits.join('')}`
}

export function decodeAnswers(code: string | null, blueprint: QuizBlueprintQuestion[]): QuizAnswers | null {
  const [, mode, gender, digits] = code?.match(/^([ef])([mf])(\d+)$/) ?? []
  if (!digits || digits.length !== blueprint.length) return null
  const selections: Record<string, string> = {}
  blueprint.forEach((q, i) => {
    const choice = q.choices[Number(digits[i]) - 1]
    if (choice) selections[q.id] = choice.id
  })
  if (Object.keys(selections).length === 0) return null
  return { mode: mode === 'e' ? 'express' : 'full', gender: gender === 'm' ? 'male' : 'female', selections }
}
