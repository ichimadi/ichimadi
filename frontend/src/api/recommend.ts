// P4 맞춤 한마디를 서버(POST /api/recommendations)에서 받는다. 서버는 LLM이 못 고르면 규칙으로 골라 항상 200을 준다.
// 5초 안에 답이 없거나 서버에 닿지 못하면 서버를 다시 부르지 않고 같은 규칙을 기기에서 돌린다 (ADR-006).
// 기기 규칙에 쓸 후보(모든 카테고리 한마디)는 진단 화면을 열 때 GET /api/phrases로 미리 받아 기기에 남겨 둔다.
import type { KeyValueStorage } from '../core/store.ts'
import type { Phrase } from '../core/types.ts'
import { ruleRecommend, type Level, type PoolPhrase, type ReasonCode, type Recommendation, type Recommender } from '../core/recommend.ts'
import type { components } from './schema.d.ts'
import { ApiError, isRecord, type ApiClient } from './client.ts'

type PhraseItem = components['schemas']['PhraseItem']
type RecommendedItem = components['schemas']['RecommendedItem']

export const RECOMMEND_TIMEOUT_MS = 5000
const POOL_KEY = 'ichimadi:phrases:all'
const ITEM_KEYS = ['id', 'set_code', 'label', 'ko', 'kana', 'ja', 'when', 'reply', 'reply_kana', 'reply_ja'] as const
const POOL_KEYS = ['id', 'setCode', 'label', 'ko', 'kana', 'ja', 'when', 'reply', 'replyKana', 'replyJa'] as const
const REASONS: readonly ReasonCode[] = ['short_easy', 'place_match', 'reply_simple', 'next_step']

const allText = (v: Record<string, unknown>, keys: readonly string[]) => keys.every((k) => typeof v[k] === 'string' && (v[k] as string).trim() !== '')

const toPool = (p: PhraseItem): PoolPhrase => ({
  id: p.id,
  setCode: p.set_code,
  label: p.label,
  ko: p.ko,
  kana: p.kana,
  ja: p.ja,
  when: p.when,
  reply: p.reply,
  replyKana: p.reply_kana,
  replyJa: p.reply_ja,
})

const isItem = (v: unknown): v is PhraseItem => isRecord(v) && allText(v, ITEM_KEYS)

/** 3개, 서로 다른 한마디, 정해진 이유 코드가 아니면 null (기기 규칙으로 대신한다) */
function parseRecommendation(v: unknown): Recommendation | null {
  if (!isRecord(v) || ![1, 2, 3].includes(v.level as number) || (v.source !== 'llm' && v.source !== 'rule')) return null
  if (!Array.isArray(v.items) || v.items.length !== 3) return null
  const items = v.items as unknown[]
  if (!items.every((it) => isRecord(it) && isItem(it.phrase) && REASONS.includes(it.reason_code as ReasonCode))) return null
  const typed = items as RecommendedItem[]
  if (new Set(typed.map((it) => it.phrase.id)).size !== 3) return null
  return {
    level: v.level as Level,
    items: typed.map((it) => ({ phrase: toPool(it.phrase), reason: it.reason_code })),
    source: v.source,
  }
}

function parsePool(v: unknown): PoolPhrase[] | null {
  if (!isRecord(v) || !Array.isArray(v.phrases) || v.phrases.length === 0) return null
  const items = v.phrases as unknown[]
  return items.every(isItem) ? (items as PhraseItem[]).map(toPool) : null
}

function parseCachedPool(v: unknown): PoolPhrase[] | null {
  if (!Array.isArray(v) || v.length === 0) return null
  return v.every((p) => isRecord(p) && allText(p, POOL_KEYS)) ? (v as PoolPhrase[]) : null
}

export function createApiRecommender(client: ApiClient, storage: KeyValueStorage, { timeoutMs = RECOMMEND_TIMEOUT_MS } = {}): Recommender {
  let pool: PoolPhrase[] | null = null
  let loading = false

  function cachedPool(): PoolPhrase[] | null {
    try {
      return parseCachedPool(JSON.parse(storage.getItem(POOL_KEY) ?? 'null'))
    } catch {
      return null
    }
  }

  /** 후보 목록을 못 받았으면 남겨 둔 것, 그것도 없으면 한마디판의 한마디(행사장 세트)로 고른다 */
  const localPool = (board: Phrase[]): PoolPhrase[] => pool ?? cachedPool() ?? board.map((p) => ({ ...p, setCode: 'hackathon' }))

  return {
    prepare() {
      if (loading) return
      loading = true
      client
        .request('GET', '/phrases', { parse: parsePool })
        .then((phrases) => {
          pool = phrases
          storage.setItem(POOL_KEY, JSON.stringify(phrases))
        })
        .catch((e) => {
          // 서버가 답했는데 이상하면 남겨 둔 것도 믿지 않는다 (phrases.ts와 같은 규칙)
          if (e instanceof ApiError && (e.status === 404 || e.code === 'bad_response')) storage.removeItem(POOL_KEY)
        })
        .finally(() => {
          loading = false
        })
    },
    async recommend(answers, board) {
      const body: components['schemas']['RecommendationRequest'] = { hangul: answers.hangul, korean: answers.korean, places: answers.places }
      try {
        return await client.request('POST', '/recommendations', { body, parse: parseRecommendation, timeoutMs })
      } catch (e) {
        // 로그인이 끊겼으면(401) 로그인 화면으로 간다. 그 밖에는 서버를 다시 부르지 않고 기기에서 고른다
        if (e instanceof ApiError && e.status === 401) throw e
        return ruleRecommend(answers, localPool(board))
      }
    },
  }
}
