// P4 레벨 진단 · 맞춤 한마디. 레벨과 규칙 추천은 서버(backend/app/services/recommendations.py)와 같은 규칙이다.
// 서버가 5초 안에 답하지 않거나 닿지 않을 때 기기에서 이 규칙으로 대신한다 (ADR-006). 문장은 받은 한마디만 쓴다.
import type { Phrase } from './types.ts'

export type Answer = 0 | 1 | 2
export type Level = 1 | 2 | 3
export type ReasonCode = 'short_easy' | 'place_match' | 'reply_simple' | 'next_step'

/** 진단 답. hangul: ハングルは読めますか？ korean: 韓国語はどのくらい知っていますか？ places: 今日行きたいところ (카테고리 code) */
export type Answers = { hangul: Answer; korean: Answer; places: string[] }

/** 카테고리(set_code)를 아는 한마디. 추천 후보 */
export type PoolPhrase = Phrase & { setCode: string }

/** llm: 서버의 Gemini가 고름, rule: 서버가 규칙으로 고름, local: 서버에 닿지 못해 기기에서 규칙으로 고름 */
export type Recommendation = {
  level: Level
  items: { phrase: PoolPhrase; reason: ReasonCode }[]
  source: 'llm' | 'rule' | 'local'
}

/** 진단 3번의 장소. 순서는 서버 카테고리 순서와 같다 */
export const PLACE_CODES = ['hackathon', 'cafe', 'convenience', 'transit'] as const

const PICK_COUNT = 3

export const levelOf = (hangul: Answer, korean: Answer): Level => {
  const score = hangul + korean
  return score <= 1 ? 1 : score === 2 ? 2 : 3
}

/** 한글 글자 수. 공백·기호는 세지 않는다 */
export const chars = (text: string) => (text.match(/[가-힣]/g) ?? []).length

/** 부탁(…주세요)이나 질문(…?) */
const isAsk = (p: Phrase) => {
  const ko = p.ko.trim()
  return ko.endsWith('?') || ko.endsWith('주세요')
}

function median(values: number[]) {
  if (values.length === 0) return 0
  const s = [...values].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

/** 작은 것이 먼저. 같으면 다음 칸, 마지막은 원래 순서 */
function sortKey(level: Level, mid: number, p: PoolPhrase, order: number): number[] {
  const n = chars(p.ko)
  const reply = chars(p.reply)
  // 한글을 못 읽고 한국어도 거의 모르는 여행자: 부탁·질문형을 먼저, 그 안에서 짧고 대답도 짧은 순
  if (level === 1) return [isAsk(p) ? 0 : 1, 2 * n + reply, order]
  // 긴 문장, 대답을 듣고 이어 갈 수 있는 질문을 먼저
  if (level === 3) return [-(n + (p.ko.trim().endsWith('?') ? 2 : 0)), order]
  return [Math.abs(n - mid), reply, order]
}

const compare = (a: number[], b: number[]) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]
  return 0
}

function ruleReason(level: Level, p: PoolPhrase, places: string[]): ReasonCode {
  if (level === 1) return chars(p.reply) <= 6 ? 'reply_simple' : 'short_easy'
  if (level === 3) return 'next_step'
  return places.includes(p.setCode) ? 'place_match' : 'short_easy'
}

/** 규칙 추천: 선택한 장소들에서 번갈아 고르고, 모자라면 나머지에서 채운다 */
export function ruleRecommend(answers: Answers, pool: PoolPhrase[]): Recommendation {
  const level = levelOf(answers.hangul, answers.korean)
  const order = [...new Set(pool.map((p) => p.setCode))]
  const places = order.filter((code) => answers.places.includes(code))
  const mid = median(pool.map((p) => chars(p.ko)))
  const ranked = pool
    .map((p, i) => ({ p, key: sortKey(level, mid, p, i) }))
    .sort((a, b) => compare(a.key, b.key))
    .map((x) => x.p)
  const picked: PoolPhrase[] = []
  const queues = places.map((code) => ranked.filter((p) => p.setCode === code))
  while (picked.length < PICK_COUNT && queues.some((q) => q.length > 0)) {
    for (const q of queues) {
      const next = q.shift()
      if (next && picked.length < PICK_COUNT) picked.push(next)
    }
  }
  for (const p of ranked) {
    if (picked.length >= PICK_COUNT) break
    if (!picked.includes(p)) picked.push(p)
  }
  return { level, items: picked.map((phrase) => ({ phrase, reason: ruleReason(level, phrase, places) })), source: 'local' }
}

/** 진단 답을 받아 추천을 돌려준다. 서버 모드는 api/recommend.ts, 오프라인 시연은 ruleRecommend. main.tsx가 고른다 */
export type Recommender = {
  /** 진단 화면을 열 때 부른다. 기기 규칙에 쓸 한마디 목록을 미리 받아 둔다 */
  prepare(): void
  /** board: 로그인 때 받은 한마디. 후보 목록을 못 받았을 때 마지막 대비로 쓴다 */
  recommend(answers: Answers, board: Phrase[]): Promise<Recommendation>
}
