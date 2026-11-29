// 오프라인 시연 모드(VITE_STORE=local)와 테스트가 쓰는 한마디. 원본은 레포 루트의 content/phrases.json (DB 시드)이고
// 서버 모드는 GET /api/phrases로 받는다. 문장을 바꿀 때는 그 파일만 고친다. kana, ja, when, reply*는 일본어 검수 전 초안이다.
import type { Phrase } from '../core/types.ts'
import type { PoolPhrase } from '../core/recommend.ts'
import data from '../../../content/phrases.json' with { type: 'json' }
import sets from '../../../content/phrase_sets.json' with { type: 'json' }

// content/phrases.json에는 다른 카테고리(cafe 등)도 들어 있다. 한마디판은 행사장 세트만 쓴다. set이 없으면 hackathon (ADR-003, seed.py와 같은 규칙)
const rows: Array<Phrase & { set?: string }> = data
export const PHRASES: Phrase[] = rows.filter((p) => (p.set ?? 'hackathon') === 'hackathon')

/** P4 맞춤 한마디의 후보 (오프라인 시연·테스트). 모든 카테고리, 파일 순서 그대로 카테고리별로 묶는다 (서버와 같은 순서) */
export const PHRASE_POOL: PoolPhrase[] = sets.map((s) => s.code).flatMap((code) =>
  rows.filter((p) => (p.set ?? 'hackathon') === code).map(({ set: _set, ...p }) => ({ ...p, setCode: code })),
)
