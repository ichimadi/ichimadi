// P4 맞춤 한마디: 레벨·기기 규칙(서버와 같은 결과), 서버 호출과 5초 대체, 화면 흐름
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createApiClient } from '../src/api/client.ts'
import { createApiRecommender } from '../src/api/recommend.ts'
import { chars, levelOf, ruleRecommend, type Answer, type Answers, type Recommendation } from '../src/core/recommend.ts'
import { bookProgress } from '../src/core/stamps.ts'
import { PHRASE_POOL, PHRASES } from '../src/data/phrases.ts'
import { reduce, type State } from '../src/ui/flow.ts'
import { fakeFetch, memoryStorage } from './helpers.ts'

const ids = (r: Recommendation) => r.items.map((it) => it.phrase.id)
const ask = (hangul: Answer, korean: Answer, places: string[]): Answers => ({ hangul, korean, places })

test('레벨은 한글 + 한국어 합으로 정한다 (서버와 같은 표)', () => {
  const table: [Answer, Answer, number][] = [
    [0, 0, 1],
    [1, 0, 1],
    [0, 1, 1],
    [1, 1, 2],
    [2, 0, 2],
    [0, 2, 2],
    [2, 1, 3],
    [2, 2, 3],
  ]
  for (const [h, k, level] of table) assert.equal(levelOf(h, k), level, `${h}+${k}`)
})

test('레벨1 규칙: 부탁·질문형을 먼저, 짧고 대답도 짧은 순. 여러 장소면 번갈아 (서버 테스트와 같은 기대값)', () => {
  const cases: [string[], string[]][] = [
    [['cafe'], ['cafe3', 'cafe6', 'cafe1']],
    [['convenience'], ['cvs4', 'cvs5', 'cvs3']],
    [['transit'], ['transit3', 'transit5', 'transit1']],
    [['hackathon'], ['q1', 'q3', 'q2']],
    [['transit', 'cafe'], ['cafe3', 'transit3', 'cafe6']],
    [['hackathon', 'cafe', 'convenience', 'transit'], ['q1', 'cafe3', 'cvs4']],
  ]
  for (const [places, expected] of cases) {
    const r = ruleRecommend(ask(0, 0, places), PHRASE_POOL)
    assert.deepEqual(ids(r), expected, places.join(','))
    assert.ok(r.items.every((it) => chars(it.phrase.ko) <= 8))
    assert.equal(r.source, 'local')
  }
})

test('레벨3 규칙은 긴 문장·질문형, 이유는 next_step', () => {
  const r = ruleRecommend(ask(2, 2, ['cafe']), PHRASE_POOL)
  assert.deepEqual(ids(r), ['cafe5', 'cafe2', 'cafe1'])
  assert.deepEqual(new Set(r.items.map((it) => it.reason)), new Set(['next_step']))
})

test('기기 규칙은 서버 규칙(Python)과 eval 12케이스 모두 같은 3개를 고른다', () => {
  const results = JSON.parse(readFileSync(new URL('../../backend/evals/p4_recommend/results.json', import.meta.url), 'utf8'))
  assert.equal(results.cases.length, 12)
  for (const c of results.cases) {
    const r = ruleRecommend(ask(c.hangul, c.korean, c.places), PHRASE_POOL)
    assert.equal(r.level, c.level, c.id)
    assert.deepEqual(ids(r), c.rule.ids, c.id)
  }
})

const serverItem = (id: string, setCode: string) => {
  const p = PHRASE_POOL.find((x) => x.id === id)!
  return {
    phrase: { id, set_code: setCode, label: p.label, ko: p.ko, kana: p.kana, ja: p.ja, when: p.when, reply: p.reply, reply_kana: p.replyKana, reply_ja: p.replyJa },
    reason_code: 'place_match',
  }
}
const serverBody = { level: 2, items: [serverItem('cafe2', 'cafe'), serverItem('cvs4', 'convenience'), serverItem('q1', 'hackathon')], source: 'llm' }
const poolBody = {
  phrases: PHRASE_POOL.map((p) => ({ id: p.id, set_code: p.setCode, label: p.label, ko: p.ko, kana: p.kana, ja: p.ja, when: p.when, reply: p.reply, reply_kana: p.replyKana, reply_ja: p.replyJa })),
}

function setup(reply: Parameters<typeof fakeFetch>[0]) {
  const storage = memoryStorage()
  const { fetch, calls } = fakeFetch(reply)
  const client = createApiClient({ fetch, storage })
  client.saveAuth('token', 'j01')
  return { calls, storage, recommender: createApiRecommender(client, storage, { timeoutMs: 50 }) }
}

test('서버가 고른 3개를 카드에 쓸 모양으로 받는다 (cafe 같은 판 밖 한마디도)', async () => {
  const { recommender, calls } = setup(() => [200, serverBody])
  const r = await recommender.recommend(ask(1, 1, ['cafe']), PHRASES)
  assert.equal(r.source, 'llm')
  assert.equal(r.level, 2)
  assert.deepEqual(ids(r), ['cafe2', 'cvs4', 'q1'])
  assert.equal(r.items[0].phrase.setCode, 'cafe')
  assert.equal(r.items[0].phrase.replyKana, PHRASE_POOL.find((p) => p.id === 'cafe2')!.replyKana)
  assert.equal(calls[0].method, 'POST')
  assert.equal(calls[0].url, '/api/recommendations')
  assert.deepEqual(calls[0].body, { hangul: 1, korean: 1, places: ['cafe'] })
  assert.equal(calls[0].headers.Authorization, 'Bearer token')
})

test('5초(여기서는 50ms) 안에 답이 없으면 서버를 다시 부르지 않고 기기 규칙으로', async () => {
  const { recommender, calls } = setup((call) => (call.method === 'GET' ? [200, poolBody] : 'hang'))
  recommender.prepare()
  await new Promise((r) => setTimeout(r, 0))
  const r = await recommender.recommend(ask(0, 0, ['cafe']), PHRASES)
  assert.equal(r.source, 'local')
  assert.deepEqual(ids(r), ['cafe3', 'cafe6', 'cafe1'])
  assert.equal(calls.filter((c) => c.method === 'POST').length, 1)
  assert.equal(calls.find((c) => c.method === 'GET')?.url, '/api/phrases')
})

test('통신 실패·5xx·이상한 응답이면 기기 규칙. 받아 둔 후보가 없으면 남겨 둔 것, 그것도 없으면 한마디판의 한마디', async () => {
  for (const reply of ['offline', [500, {}], [200, { level: 1, items: [], source: 'llm' }]] as const) {
    const { recommender } = setup(() => reply as never)
    const r = await recommender.recommend(ask(0, 0, ['cafe']), PHRASES)
    assert.equal(r.source, 'local')
    // 후보를 못 받았으므로 행사장 세트에서 고른다
    assert.deepEqual(ids(r), ['q1', 'q3', 'q2'])
  }
  const cached = setup((call) => (call.method === 'GET' ? [200, poolBody] : 'offline'))
  cached.recommender.prepare()
  await new Promise((r) => setTimeout(r, 0))
  const again = createApiRecommender(createApiClient({ fetch: fakeFetch(() => 'offline').fetch, storage: cached.storage }), cached.storage)
  assert.deepEqual(ids(await again.recommend(ask(0, 0, ['convenience']), PHRASES)), ['cvs4', 'cvs5', 'cvs3'])
})

test('로그인이 끊겼으면(401) 대신하지 않고 던진다', async () => {
  const { recommender } = setup(() => [401, { code: 'unauthorized', message_ja: 'ログインが必要です。' }])
  await assert.rejects(recommender.recommend(ask(0, 0, ['cafe']), PHRASES))
})

const result: Recommendation = ruleRecommend(ask(0, 0, ['cafe']), PHRASE_POOL)

function onBoard(): State {
  return reduce(null, { type: 'signedIn', accountId: 'j01', profile: { animal: 'tiger', koreanName: '양자' }, stamps: [], phrases: PHRASES, first: 'board' })
}

test('흐름: 판 → 진단 → 고르는 중 → 결과 → 카드 → 상대방 → 도장. 결과에서 연 카드는 뒤로 가면 결과로', () => {
  let s = reduce(onBoard(), { type: 'openCheck' })
  assert.deepEqual(s?.screen, { kind: 'check' })
  s = reduce(s, { type: 'checkSent' })
  assert.deepEqual(s?.screen, { kind: 'recommending' })
  s = reduce(s, { type: 'recommendReady', result })
  assert.deepEqual(s?.screen, { kind: 'recommended', result })
  const phrase = result.items[0].phrase
  s = reduce(s, { type: 'openRecommended', phrase })
  assert.deepEqual(s?.screen, { kind: 'card', phrase, from: result })
  assert.deepEqual(reduce(s, { type: 'back' })?.screen, { kind: 'recommended', result })
  assert.deepEqual(reduce(s, { type: 'toResult' })?.screen, { kind: 'recommended', result })
  s = reduce(s, { type: 'said' })
  assert.deepEqual(s?.screen, { kind: 'partner', phrase, from: result })
  assert.deepEqual(reduce(s, { type: 'again' })?.screen, { kind: 'card', phrase, from: result })
  s = reduce(s, { type: 'stamped', at: '2026-11-29T09:00:00Z' })
  assert.deepEqual(s?.screen, { kind: 'stamped', phrase })
  assert.deepEqual(s?.stamps, [{ phraseId: 'cafe3', at: '2026-11-29T09:00:00Z' }])
  // 판 밖 한마디(cafe3) 도장은 한마디판·도장첩의 N/6에 들어가지 않는다
  assert.deepEqual(bookProgress(s!.stamps, PHRASES), { count: 0, total: 6, complete: false })
})

test('고르는 중에 판으로 돌아갔으면 늦게 온 결과는 무시한다. 판의 카드는 그대로 판으로 돌아간다', () => {
  const back = reduce(reduce(reduce(onBoard(), { type: 'openCheck' }), { type: 'checkSent' }), { type: 'toBoard' })
  assert.deepEqual(reduce(back, { type: 'recommendReady', result })?.screen, { kind: 'board' })
  const card = reduce(onBoard(), { type: 'openPouch', phrase: PHRASES[0], instant: true })
  assert.deepEqual(card?.screen, { kind: 'card', phrase: PHRASES[0] })
  assert.equal(reduce(card, { type: 'toResult' }), card)
  assert.deepEqual(reduce(card, { type: 'back' })?.screen, { kind: 'board' })
})

test('진단은 판·결과에서만 연다 (첫 진입의 설정 화면에서는 열지 않는다)', () => {
  const setup = reduce(null, { type: 'signedIn', accountId: 'j01', profile: { animal: null, koreanName: null }, stamps: [], phrases: PHRASES, first: 'setup' })
  assert.equal(reduce(setup, { type: 'openCheck' }), setup)
  const recommended = reduce(reduce(reduce(onBoard(), { type: 'openCheck' }), { type: 'checkSent' }), { type: 'recommendReady', result })
  assert.deepEqual(reduce(recommended, { type: 'openCheck' })?.screen, { kind: 'check' })
  assert.deepEqual(reduce(recommended, { type: 'back' })?.screen, { kind: 'board' })
})
