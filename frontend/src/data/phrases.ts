// 오프라인 시연 모드(VITE_STORE=local)와 테스트가 쓰는 한마디. 원본은 레포 루트의 content/phrases.json (DB 시드)이고
// 서버 모드는 GET /api/phrases로 받는다. 문장을 바꿀 때는 그 파일만 고친다. kana, ja, when, reply*는 일본어 검수 전 초안이다.
import type { Phrase } from '../core/types.ts'
import data from '../../../content/phrases.json' with { type: 'json' }

// set이 없으면 hackathon (ADR-003, seed.py와 같은 규칙)
const rows: Array<Phrase & { set?: string }> = data
/** 모든 카테고리. 서버의 GET /api/phrases(set_code 없음)와 같다 */
export const ALL_PHRASES: Phrase[] = rows.map((p) => ({ ...p, set: p.set ?? 'hackathon' }))
/** 행사장 세트만 */
export const PHRASES: Phrase[] = rows.filter((p) => (p.set ?? 'hackathon') === 'hackathon')
