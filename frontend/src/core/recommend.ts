// P4 레벨 진단 · 맞춤 한마디 (ADR-006).
// 레벨은 「知ってる韓国語」 탭 결과로 규칙이 정한다. 추천은 content/recommendations.json(추천표)에서 찾기만 한다.
// 표는 개발할 때 고르고 사람이 확인한 것이다. 앱이 도는 동안에는 LLM도 서버도 부르지 않는다. 문장은 받은 한마디만 쓴다.
import type { Phrase } from './types.ts'

export type Answer = 0 | 1 | 2
export type Level = 1 | 2 | 3
export type ReasonCode = 'short_easy' | 'place_match' | 'reply_simple' | 'next_step'

/** 방문 목적(진단 ①). 지금은 결과에 담아 두기만 한다. 나중에 광고 지면과 장소별 추천에 쓴다 */
// 선택지는 방한 일본인 지출 근거로 정했다: 식도락 75.1%·쇼핑 71.6%(외래관광객조사 2024), 헬스케어가 카드 지출의 19%(Visa 2024-25), 推し活 12%(NEWT 2025)
export type Purpose = 'food' | 'shopping' | 'beauty' | 'kpop'
export const PURPOSES: Purpose[] = ['food', 'shopping', 'beauty', 'kpop']

/** 목적 → 추천표의 장소(P3 서울편 세트). 맞는 세트가 없으면 null(교통·카페·편의점을 섞은 줄) */
export const PURPOSE_PLACE: Record<Purpose, string | null> = { food: 'cafe', shopping: 'convenience', beauty: null, kpop: null }

/** 동행(진단 ①). 목적처럼 지금은 결과에 담아 두기만 한다. 나중에 음식점·투어·다음 여행 숙소 광고에 쓴다 */
export type Companion = 'solo' | 'pair' | 'family' | 'group'
export const COMPANIONS: Companion[] = ['solo', 'pair', 'family', 'group']

/**
 * 「知ってる韓国語」 문항의 묶음.
 * warmup: 누구나 아는 인사(레벨에 안 씀, 관심 신호) · basic: 여행 기본 · talk: 대화를 잇는 말 · decoy: 실제로 없는 말(과장 보정)
 */
export type Tier = 'warmup' | 'basic' | 'talk' | 'decoy'
export type KnownWord = { ko: string; kana: string; tier: Tier }

/** 탭한 단어를 묶음별로 센 값. basic·talk는 가짜 단어 보정 뒤의 값이다 */
export type Profile = { warmup: number; basic: number; talk: number; decoy: number; known: number }

/** 진단 답. purpose: 韓国に来た目的は？ companion: 誰と来ましたか？ intent: 今日はどのくらい話してみたい？ tapped: 탭한 단어 */
export type Answers = { purpose: Purpose; companion: Companion; intent: Answer; tapped: KnownWord[] }

export type Recommendation = {
  level: Level
  purpose: Purpose
  companion: Companion
  profile: Profile
  items: { phrase: Phrase; reason: ReasonCode }[]
}

/**
 * 탭한 단어를 묶음별로 센다. 가짜 단어를 하나 누를 때마다 가장 높은 묶음(talk → basic)에서 하나를 지운다.
 * known은 화면에 보이는 「知ってる言葉 N個」: 가짜 단어를 뺀 실제 단어 수
 */
export function profileOf(tapped: KnownWord[]): Profile {
  const count = (t: Tier) => tapped.filter((w) => w.tier === t).length
  let talk = count('talk')
  let basic = count('basic')
  const decoy = count('decoy')
  for (let i = 0; i < decoy; i++) {
    if (talk > 0) talk--
    else if (basic > 0) basic--
  }
  const warmup = count('warmup')
  return { warmup, basic, talk, decoy, known: warmup + count('basic') + count('talk') }
}

/**
 * 레벨 규칙 (LLM 없음). warmup은 쓰지 않는다.
 * 3: 대화 2개 이상 그리고 여행 기본 2개 이상 · 2: 여행 기본 2개 이상 또는 대화 1개 이상 · 1: 그 밖
 */
export function levelOfProfile(p: Profile): Level {
  if (p.talk >= 2 && p.basic >= 2) return 3
  if (p.basic >= 2 || p.talk >= 1) return 2
  return 1
}

/** 추천표 한 줄. skill은 레벨-1(0·1·2). place는 목적에서 정한 세트(PURPOSE_PLACE), null은 섞은 줄 */
export type TableRow = {
  skill: number
  intent: number
  place: string | null
  picks: { phrase_id: string; reason_code: string }[]
}

const REASONS: ReasonCode[] = ['short_easy', 'place_match', 'reply_simple', 'next_step']

/**
 * 진단 답으로 레벨을 정하고, 목적의 장소와 의향으로 표에서 줄을 찾는다. phrases는 받아 둔 한마디 전부(모든 세트).
 * 표의 id가 한마디판에 없으면(비활성 등) 그 카드만 뺀다. 줄이 없으면 빈 결과.
 */
export function recommend(answers: Answers, phrases: Phrase[], table: TableRow[]): Recommendation {
  const profile = profileOf(answers.tapped)
  const level = levelOfProfile(profile)
  const place = PURPOSE_PLACE[answers.purpose]
  const row = table.find((r) => r.skill === level - 1 && r.intent === answers.intent && r.place === place)
  const items = (row?.picks ?? []).flatMap((pick) => {
    const phrase = phrases.find((p) => p.id === pick.phrase_id)
    const reason = REASONS.find((r) => r === pick.reason_code)
    return phrase && reason ? [{ phrase, reason }] : []
  })
  return { level, purpose: answers.purpose, companion: answers.companion, profile, items }
}
