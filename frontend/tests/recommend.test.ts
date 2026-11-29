// P4 맞춤 한마디: 단어 탭 → 레벨 규칙, 목적별 추천표 조회, 추천표·문항 데이터 검증, 화면 흐름
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { levelOfProfile, profileOf, recommend, PURPOSE_PLACE, PURPOSES, type Answers, type KnownWord, type Purpose, type Recommendation, type Tier } from '../src/core/recommend.ts'
import { setProgress } from '../src/core/seoul.ts'
import { KNOWN_WORDS } from '../src/data/levelCheck.ts'
import { ALL_PHRASES, PHRASES } from '../src/data/phrases.ts'
import { RECOMMEND_TABLE } from '../src/data/recommendations.ts'
import { reduce, type State } from '../src/ui/flow.ts'

const ids = (r: Recommendation) => r.items.map((it) => it.phrase.id)
const of = (tier: Tier, n: number) => KNOWN_WORDS.filter((w) => w.tier === tier).slice(0, n)
const tap = (counts: Partial<Record<Tier, number>>): KnownWord[] =>
  (Object.entries(counts) as [Tier, number][]).flatMap(([tier, n]) => of(tier, n))
const ask = (tapped: KnownWord[], purpose: Purpose = 'kpop'): Answers => ({ purpose, companion: 'pair', tapped })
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

test('누구나 아는 인사(warmup)는 다 눌러도 레벨을 올리지 않는다. 「知ってる言葉」 수에는 들어간다', () => {
  assert.equal(levelOf({ warmup: 3 }), 1)
  assert.equal(levelOf({ warmup: 3, basic: 1 }), 1)
  assert.deepEqual(profileOf(tap({ warmup: 2, basic: 2, talk: 1 })), { warmup: 2, basic: 2, talk: 1, known: 5 })
})

test('추천: 목적의 장소 줄에서 3개, 쉬운 것부터', () => {
  const l1 = recommend(ask([], 'food'), ALL_PHRASES, RECOMMEND_TABLE)
  assert.equal(l1.level, 1)
  assert.deepEqual(ids(l1), ['food3', 'food2', 'cafe1'])
  const l2 = recommend(ask(tap({ basic: 2 }), 'shopping'), ALL_PHRASES, RECOMMEND_TABLE)
  assert.equal(l2.level, 2)
  assert.deepEqual(ids(l2), ['shop2', 'shop3', 'cvs1'])
  assert.equal(l2.items[0].reason, 'place_match')
  const kpop = recommend(ask(tap({ basic: 2, talk: 2 }), 'kpop'), ALL_PHRASES, RECOMMEND_TABLE)
  assert.equal(kpop.level, 3)
  assert.deepEqual(ids(kpop), ['sight2', 'sight4', 'transit4'])
  assert.equal(kpop.purpose, 'kpop')
  const mixed = recommend(ask([], 'beauty'), ALL_PHRASES, RECOMMEND_TABLE)
  assert.deepEqual(ids(mixed), ['transit3', 'shop1', 'sight5'])
  assert.equal(kpop.companion, 'pair')
})

test('표의 id가 받아 둔 한마디에 없으면 그 카드만 빼고, 줄이 없으면 빈 결과', () => {
  const withoutFood2 = ALL_PHRASES.filter((p) => p.id !== 'food2')
  assert.deepEqual(ids(recommend(ask([], 'food'), withoutFood2, RECOMMEND_TABLE)), ['food3', 'cafe1'])
  assert.deepEqual(recommend(ask([]), ALL_PHRASES, []).items, [])
  assert.deepEqual(recommend(ask([]), PHRASES, RECOMMEND_TABLE).items, [])
})

test('추천표: 장소(食事·買い物·観光·섞음) × 레벨 3 = 12줄, 줄마다 3개, 서울편 세트 id만, 중복 없음, 이유 코드 정해진 값', () => {
  const seoul = new Map(ALL_PHRASES.filter((p) => p.set !== 'hackathon').map((p) => [p.id, p.set]))
  const reasons = new Set(['short_easy', 'place_match', 'reply_simple', 'next_step'])
  const places = [...new Set(PURPOSES.map((p) => PURPOSE_PLACE[p]))]
  assert.equal(RECOMMEND_TABLE.length, places.length * 3)
  for (const place of places) {
    for (const skill of [0, 1, 2]) {
      const rows = RECOMMEND_TABLE.filter((r) => r.skill === skill && r.place === place)
      assert.equal(rows.length, 1, `${place}/${skill}`)
      const picks = rows[0].picks
      assert.equal(picks.length, 3, `${place}/${skill}`)
      assert.equal(new Set(picks.map((p) => p.phrase_id)).size, 3)
      for (const p of picks) {
        assert.ok(seoul.has(p.phrase_id), p.phrase_id)
        assert.ok(reasons.has(p.reason_code), p.reason_code)
        // 「今日行くところで使える」는 목적의 장소와 같은 세트일 때만
        if (p.reason_code === 'place_match') assert.equal(seoul.get(p.phrase_id), place, p.phrase_id)
      }
      if (place) assert.equal(seoul.get(picks[0].phrase_id), place, `${place} 줄의 첫 카드는 그 장소`)
    }
  }
})

test('단어 문항: 짧은 표현 10개(인사 3·기본 4·대화 3), 같은 말 없음, 가나 있음', () => {
  const count = (t: Tier) => KNOWN_WORDS.filter((w) => w.tier === t).length
  assert.equal(KNOWN_WORDS.length, 10)
  assert.deepEqual([count('warmup'), count('basic'), count('talk')], [3, 4, 3])
  assert.equal(new Set(KNOWN_WORDS.map((w) => w.ko)).size, 10)
  assert.ok(KNOWN_WORDS.every((w) => w.kana.length > 0))
  // 한 칸에 들어가는 짧은 표현 (공백 포함 7자 이하)
  assert.ok(KNOWN_WORDS.every((w) => w.ko.length <= 7), KNOWN_WORDS.map((w) => w.ko).join(','))
})

const onBoard = (): State =>
  reduce(null, { type: 'signedIn', accountId: 'j01', profile: { animal: 'tiger', koreanName: '양자' }, stamps: [], phrases: ALL_PHRASES, first: 'board' })!
const result = recommend(ask(tap({ basic: 2 }), 'food'), ALL_PHRASES, RECOMMEND_TABLE)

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
  assert.equal(setProgress(s!.stamps, ALL_PHRASES, 'food').count, 1)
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

test('첫 진입: 도장을 정하면 레벨 진단 → 결과 → マップ. 다시 해도 첫 진입 흐름, 홈의 버튼으로 연 진단은 マップ로 가지 않는다', () => {
  const setup = reduce(null, { type: 'signedIn', accountId: 'j02', profile: { animal: null, koreanName: null }, stamps: [], phrases: ALL_PHRASES, first: 'setup' })
  let s = reduce(setup, { type: 'profileSaved', profile: { animal: 'tiger', koreanName: '양자' } })
  assert.deepEqual(s?.screen, { kind: 'check', first: true })
  s = reduce(s, { type: 'recommendReady', result })
  assert.deepEqual(s?.screen, { kind: 'recommended', result, first: true })
  assert.deepEqual(reduce(s, { type: 'openCheck' })?.screen, { kind: 'check', first: true })
  assert.deepEqual(reduce(s, { type: 'finishFirstCheck' })?.screen, { kind: 'map' })
  const fromHome = reduce(reduce(onBoard(), { type: 'openCheck' }), { type: 'recommendReady', result })
  assert.equal(reduce(fromHome, { type: 'finishFirstCheck' }), fromHome)
})
