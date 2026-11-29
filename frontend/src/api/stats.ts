// 「n人に通じました」(P2 통계, GET /api/stats). 카드를 열 때 뒤에서 부른다. 카드는 이것을 기다리지 않는다.
import type { HeardSource } from '../core/types.ts'
import type { components } from './schema.d.ts'
import { isRecord, type ApiClient } from './client.ts'

type PhraseStat = components['schemas']['PhraseStat']

/** 카드를 기다리게 하지 않도록 짧게 기다린다. 넘으면 그 줄만 안 보인다 */
const STATS_TIMEOUT_MS = 3000

function parseStats(v: unknown): Map<string, number> | null {
  if (!isRecord(v) || !Array.isArray(v.phrases)) return null
  const items = v.phrases as unknown[]
  const ok = items.every((p) => isRecord(p) && typeof p.phrase_id === 'string' && typeof p.understood_count === 'number')
  return ok ? new Map((items as PhraseStat[]).map((p) => [p.phrase_id, p.understood_count])) : null
}

export function createApiHeardSource(client: ApiClient): HeardSource {
  return () => client.request('GET', '/stats', { parse: parseStats, timeoutMs: STATS_TIMEOUT_MS })
}
