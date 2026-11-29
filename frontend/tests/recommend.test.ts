// P4 맞춤 한마디: 단어 탭 → 레벨 규칙(가짜 단어 보정), 추천표 조회, 추천표·문항 데이터 검증, 화면 흐름
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { levelOfProfile, profileOf, recommend, PURPOSE_PLACE, PURPOSES, type Answer, type Answers, type KnownWord, type Purpose, type Recommendation, type Tier } from '../src/core/recommend.ts'
import { setProgress } from '../src/core/seoul.ts'
import { KNOWN_WORDS } from '../src/data/levelCheck.ts'
import { ALL_PHRASES, PHRASES } from '../src/data/phrases.ts'
import { RECOMMEND_TABLE } from '../src/data/recommendations.ts'
import { reduce, type State } from '../src/ui/flow.ts'

const ids = (r: Recommendation) => r.items.map((it) => it.phrase.id)
const of = (tier: Tier, n: number) => KNOWN_WORDS.filter((w) => w.tier === tier).slice(0, n)
const tap = (counts: Partial<Record<Tier, number>>): KnownWord[] =>
  (Object.entries(counts) as [Tier, number][]).flatMap(([tier, n]) => of(tier, n))
const ask = (tapped: KnownWord[], intent: Answer = 2, purpose: Purpose = 'kpop'): Answers => ({ purpose, companion: 'pair', intent, tapped })
const levelOf = (counts: Partial<Record<Tier, number>>) => levelOfProfile(profileOf(tap(counts)))

test('레벨 규칙: 대화 2+기본 2 → 3, 기본 2 또는 대화 1 → 2, 그 밖 → 1', () => {
  assert.equal(levelOf({}), 1)
  assert.equal(levelOf({ basic: 1 }), 1)
  assert.equal(levelOf({ basic: 2 }), 2)
  assert.equal(levelOf({ talk: 1 }), 2)
  assert.equal(levelOf({ basic: 1, talk: 2 }), 2)
  assert.equal(levelOf({ basic: 2, talk: 2 }), 3)
  assert.equal(levelOf({ basic: 4, talk: 3 }), 3)
})

test('누구나 아는 인사(warmup)는 다 눌러도 레벨을 올리지 않는다', () => {
  assert.equal(levelOf({ warmup: 3 }), 1)
  assert.equal(levelOf({ warmup: 3, basic: 1 }), 1)
})

test('가짜 단어를 누르면 가장 높은 묶음부터 하나씩 지운다 (과장 보정)', () => {
  assert.equal(levelOf({ basic: 2, talk: 2 }), 3)
  assert.equal(levelOf({ basic: 2, talk: 2, decoy: 1 }), 2)
  assert.equal(levelOf({ basic: 2, talk: 1, decoy: 2 }), 1)
  assert.equal(levelOf({ talk: 1, decoy: 1 }), 1)
  const p = profileOf(tap({ warmup: 2, basic: 2, talk: 1, decoy: 1 }))
  assert.deepEqual(p, { warmup: 2, basic: 2, talk: 0, decoy: 1, known: 5 })
})

test('추천: 목적의 장소 줄에서 의향(1·2·3개)만큼, 쉬운 것부터', () => {
  const l1 = recommend(ask([], 0, 'food'), ALL_PHRASES, RECOMMEND_TABLE)
  assert.equal(l1.level, 1)
  assert.deepEqual(ids(l1), ['cafe3'])
  const l2 = recommend(ask(tap({ basic: 2 }), 2, 'shopping'), ALL_PHRASES, RECOMMEND_TABLE)
  assert.equal(l2.level, 2)
  assert.deepEqual(ids(l2), ['cvs1', 'cvs3', 'cvs2'])
  assert.equal(l2.items[0].reason, 'place_match')
  const mixed = recommend(ask(tap({ basic: 2, talk: 2 }), 1, 'kpop'), ALL_PHRASES, RECOMMEND_TABLE)
  assert.equal(mixed.level, 3)
  assert.deepEqual(ids(mixed), ['transit2', 'cafe5'])
  assert.equal(mixed.purpose, 'kpop')
  assert.equal(mixed.companion, 'pair')
})

test('표의 id가 받아 둔 한마디에 없으면 그 카드만 빼고, 줄이 없으면 빈 결과', () => {
  const withoutCafe6 = ALL_PHRASES.filter((p) => p.id !== 'cafe6')
  assert.deepEqual(ids(recommend(ask([], 2, 'food'), withoutCafe6, RECOMMEND_TABLE)), ['cafe3', 'cafe4'])
  assert.deepEqual(recommend(ask([], 2), ALL_PHRASES, []).items, [])
  assert.deepEqual(recommend(ask([], 2), PHRASES, RECOMMEND_TABLE).items, [])
})

test('추천표: 장소(cafe·convenience·섞음) × 레벨 3 × 의향 3 = 27줄, 개수 = 의향+1, 서울편 세트 id만, 중복 없음, 이유 코드 정해진 값', () => {
  const seoul = new Map(ALL_PHRASES.filter((p) => p.set !== 'hackathon').map((p) => [p.id, p.set]))
  const reasons = new Set(['short_easy', 'place_match', 'reply_simple', 'next_step'])
  const places = [...new Set(PURPOSES.map((p) => PURPOSE_PLACE[p]))]
  assert.equal(RECOMMEND_TABLE.length, places.length * 9)
  for (const place of places) {
    for (const skill of [0, 1, 2]) {
      for (const intent of [0, 1, 2]) {
        const rows = RECOMMEND_TABLE.filter((r) => r.skill === skill && r.intent === intent && r.place === place)
        assert.equal(rows.length, 1, `${place}/${skill}/${intent}`)
        const picks = rows[0].picks
        assert.equal(picks.length, intent + 1, `${place}/${skill}/${intent}`)
        assert.equal(new Set(picks.map((p) => p.phrase_id)).size, picks.length)
        for (const p of picks) {
          assert.ok(seoul.has(p.phrase_id), p.phrase_id)
          assert.ok(reasons.has(p.reason_code), p.reason_code)
          // 「今日行くところで使える」는 목적의 장소와 같은 세트일 때만
          if (p.reason_code === 'place_match') assert.equal(seoul.get(p.phrase_id), place, p.phrase_id)
        }
        if (place) assert.equal(seoul.get(picks[0].phrase_id), place, `${place} 줄의 첫 카드는 그 장소`)
      }
    }
  }
})

test('단어 문항: 12개, 묶음별 개수(인사 3·기본 4·대화 3·가짜 2), 같은 단어 없음, 가짜 단어는 맨 끝에 몰리지 않음', () => {
  const count = (t: Tier) => KNOWN_WORDS.filter((w) => w.tier === t).length
  assert.equal(KNOWN_WORDS.length, 12)
  assert.deepEqual([count('warmup'), count('basic'), count('talk'), count('decoy')], [3, 4, 3, 2])
  assert.equal(new Set(KNOWN_WORDS.map((w) => w.ko)).size, 12)
  assert.notEqual(KNOWN_WORDS.at(-1)?.tier, 'decoy')
  assert.ok(KNOWN_WORDS.every((w) => w.kana.length > 0))
})

const onBoard = (): State =>
  reduce(null, { type: 'signedIn', accountId: 'j01', profile: { animal: 'tiger', koreanName: '양자' }, stamps: [], phrases: ALL_PHRASES, first: 'board' })!
const result = recommend(ask(tap({ basic: 2 }), 2, 'food'), ALL_PHRASES, RECOMMEND_TABLE)

test('흐름: 판 → 진단 → 결과(기다림 없음) → 카드 → 상대방 → 도장. 결과에서 연 카드는 뒤로 가면 결과로', () => {
  let s = reduce(onBoard(), { type: 'openCheck' })
  assert.equal(s?.screen.kind, 'check')
  s = reduce(s, { type: 'recommendReady', result })
  assert.deepEqual(s?.screen, { kind: 'recommended', result })
  const phrase = result.items[0].phrase
  s = reduce(s, { type: 'openRecommended', phrase })
  assert.deepEqual(s?.screen, { kind: 'card', phrase, from: result })
  assert.deepEqual(reduce(s, { type: 'back' })?.screen, { kind: 'recommended', result })
  assert.deepEqual(reduce(s, { type: 'toResult' })?.screen, { kind: 'recommended', result })
  s = reduce(s, { type: 'said' })
  assert.deepEqual(s?.screen, { kind: 'partner', phrase, from: result })
  s = reduce(s, { type: 'stamped', at: '2026-11-29T09:00:00Z' })
  assert.deepEqual(s?.screen, { kind: 'stamped', phrase })
  assert.deepEqual(s!.stamps.map((st) => st.phraseId), [phrase.id])
  // 추천 카드(카페 등)도 그 세트의 진행도에 들어간다
  assert.equal(setProgress(s!.stamps, ALL_PHRASES, 'cafe').count, 1)
})

test('결과는 진단 화면에서만 받는다. 판의 카드는 그대로 판으로 돌아간다', () => {
  const board = onBoard()
  assert.equal(reduce(board, { type: 'recommendReady', result }), board)
  const set = reduce(board, { type: 'openSet', set: 'cafe' })
  const card = reduce(set, { type: 'openPouch', phrase: ALL_PHRASES.find((p) => p.id === 'cafe1')!, instant: true })
  assert.equal(reduce(card, { type: 'toResult' }), card)
  assert.deepEqual(reduce(card, { type: 'back' })?.screen, { kind: 'set', set: 'cafe' })
})

test('진단은 판·결과에서만 연다 (첫 진입의 설정 화면에서는 열지 않는다)', () => {
  const setup = reduce(null, { type: 'signedIn', accountId: 'j01', profile: { animal: null, koreanName: null }, stamps: [], phrases: PHRASES, first: 'setup' })
  assert.equal(reduce(setup, { type: 'openCheck' }), setup)
  const recommended = reduce(reduce(onBoard(), { type: 'openCheck' }), { type: 'recommendReady', result })
  assert.deepEqual(reduce(recommended, { type: 'openCheck' })?.screen, { kind: 'check' })
})
