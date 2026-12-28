import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EXPRESS_QUESTION_IDS, FIND_YOUR_SCNT_BLUEPRINT as QUESTIONS } from '../src/data/findYourScntBlueprint.ts'
import { matcherAr } from '../src/data/scntMatcherAr.ts'
import { scntMatcherData } from '../src/data/scntMatcherData.ts'
import { decodeMatch, encodeMatch, matcherContent } from '../src/lib/matcherContent.ts'
import { decodeAnswers, encodeAnswers, pickScent, pickTester } from '../src/lib/quizMatch.ts'

const products = [
  ['azure-code', 'executive', 'male'],
  ['deep-horizon', 'explorer', 'male'],
  ['golden-bloom', 'icon', 'female'],
  ['cobalt-drive', 'executive', 'male'],
  ['lumiere', 'icon', 'female'],
  ['amber-rush', 'charmer', 'male'],
  ['noir-velvet', 'charmer', 'male'],
  ['tropical-drift', 'explorer', 'male'],
].map(([id, collection, gender]) => ({ id, collection, gender }))
const byId = (id) => products.find((p) => p.id === id)
const tester = (matched, ranked, from = products) => pickTester(from, byId(matched), ranked).id

test("a women's match gets the other women's scent as its tester", () => {
  const ranked = ['executive', 'explorer', 'charmer', 'icon']
  assert.equal(tester('golden-bloom', ranked), 'lumiere')
  assert.equal(tester('lumiere', ranked), 'golden-bloom')
})

test("a men's tester skips collections with no men's scent, and is never the matched scent", () => {
  assert.equal(tester('azure-code', ['icon', 'executive', 'explorer', 'charmer']), 'deep-horizon')
  assert.equal(tester('azure-code', ['executive', 'icon'], products.filter((p) => p.collection === 'executive')), 'cobalt-drive')
})

test('every scent wins a fair share of the quiz', () => {
  for (const questions of [QUESTIONS, QUESTIONS.filter((q) => EXPRESS_QUESTION_IDS.includes(q.id))]) {
    const wins = {}
    const total = 4 ** questions.length
    for (let n = 0; n < total; n++) {
      const scores = { executive: 0, explorer: 0, charmer: 0, icon: 0 }
      const picks = { ...scores }
      questions.forEach((q, i) => {
        for (const [id, value] of Object.entries(q.choices[Math.floor(n / 4 ** i) % 4].score)) {
          scores[id] += value
          if (value >= 3) picks[id]++
        }
      })
      const men = ['executive', 'explorer', 'charmer'].sort((a, b) => scores[b] - scores[a] || picks[b] - picks[a])[0]
      for (const collection of [men, 'icon']) {
        const { id } = pickScent(products.filter((p) => p.collection === collection), picks)
        wins[id] = (wins[id] ?? 0) + 1 / total
      }
    }
    for (const { id } of products) assert.ok(wins[id] > 0.09, `${id} wins ${wins[id]}`)
  }
})

test('a quiz result survives the trip through its link', () => {
  const answers = { mode: 'full', gender: 'female', selections: { entrance: 'q1-2', notes: 'q7-4' } }
  assert.deepEqual(decodeAnswers(encodeAnswers(answers, QUESTIONS), QUESTIONS), answers)
  for (const bad of [null, '', 'fm', 'fm00000000', 'xm11111111', 'fm111']) assert.equal(decodeAnswers(bad, QUESTIONS), null)
})

test('a matcher result survives the trip through its link', () => {
  const match = { eventId: 'ev-02-padel', audience: 'for_her', side: 'b' }
  assert.deepEqual(decodeMatch(encodeMatch(match)), match)
  for (const bad of [null, 'ev-99.him.a', 'ev-02-padel.him.c']) assert.equal(decodeMatch(bad), null)
})

test('everything in the matcher has Arabic text', () => {
  assert.deepEqual(Object.keys(matcherAr.events), scntMatcherData.events.map((e) => e.eventId))
  assert.deepEqual(Object.keys(matcherAr.categories), scntMatcherData.macroCategories.map((c) => c.id))
  const { fragrances, categories, events } = matcherContent('ar')
  const shown = [
    ...Object.values(fragrances).flatMap((f) => [f.name, f.collection, f.tagline, ...f.keyNotes]),
    ...categories.flatMap((c) => [c.label, c.subtext, c.botReaction, c.badgeLabel]),
    ...events.flatMap((e) => [e.title, e.prompt, ...[e.for_him.a, e.for_him.b, e.for_her.a, e.for_her.b].flatMap((o) => [o.buttonLabel, o.vibeTag, o.pitch])]),
  ]
  for (const text of shown) assert.match(text, /^[^A-Za-z]+$/)
})
