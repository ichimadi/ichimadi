// P3 서울편: 상황(카테고리) 6개와 상황별 진행도. 화면 코드 없음.
// 한마디는 서버에서 받은 목록(set_code)으로 나눈다. 여기 없는 상황(hackathon 등)은 서울편에 보이지 않는다.
import type { Phrase, Stamp } from './types.ts'
import { bookProgress } from './stamps.ts'

export type SeoulSet = {
  code: string
  /** 화면 이름 (일본어) */
  name: string
}

/** 상황 순서 = 한마디판 창 순서 = 책장 순서. 코드는 content/phrase_sets.json의 code와 같다 */
export const SEOUL_SETS: readonly SeoulSet[] = [
  { code: 'sight', name: '観光' },
  { code: 'cafe', name: 'カフェ' },
  { code: 'shopping', name: '買い物' },
  { code: 'food', name: '食事' },
  { code: 'convenience', name: 'コンビニ' },
  { code: 'transit', name: '交通' },
]

/**
 * 서버에 서울편 한마디가 아직 하나도 없을 때(콘텐츠가 들어가기 전) 앱이 비지 않도록 행사장 세트를 상황 하나로 보인다.
 * 서울편 한마디가 하나라도 있으면 행사장은 보이지 않는다
 */
export const VENUE_SET: SeoulSet = { code: 'hackathon', name: 'ハッカソン' }

export const seoulSet = (code: string): SeoulSet | undefined => [...SEOUL_SETS, VENUE_SET].find((s) => s.code === code)

/** 한 상황의 한마디 (받은 순서 그대로) */
export const phrasesOf = (phrases: Phrase[], code: string): Phrase[] => phrases.filter((p) => (p.set ?? VENUE_SET.code) === code)

/** 상황 고르기에 보일 상황. 서울편 상황 중 한마디가 있는 것만, 하나도 없으면 행사장 하나 */
export function activeSets(phrases: Phrase[]): SeoulSet[] {
  const seoul = SEOUL_SETS.filter((s) => phrasesOf(phrases, s.code).length > 0)
  if (seoul.length > 0) return seoul
  return phrasesOf(phrases, VENUE_SET.code).length > 0 ? [VENUE_SET] : []
}

/** 책장(スタンプ帳)의 책. 상황 고르기의 상황에 더해, 행사장(해커톤) 한마디가 있으면 그 책을 맨 끝에 꽂는다 (MVP의 해커톤 도장첩) */
export function shelfSets(phrases: Phrase[]): SeoulSet[] {
  const sets = activeSets(phrases)
  if (sets.some((s) => s.code === VENUE_SET.code) || phrasesOf(phrases, VENUE_SET.code).length === 0) return sets
  return [...sets, VENUE_SET]
}

/** 상황 고르기에 보이는 상황의 한마디 전부 */
export const visiblePhrases = (phrases: Phrase[]): Phrase[] => activeSets(phrases).flatMap((s) => phrasesOf(phrases, s.code))

/** 상황 하나의 진행도. ratio는 낙관이 아래부터 차오르는 비율(0~1) */
export function setProgress(stamps: Stamp[], phrases: Phrase[], code: string) {
  const p = bookProgress(stamps, phrasesOf(phrases, code))
  return { ...p, ratio: p.total === 0 ? 0 : p.count / p.total }
}
