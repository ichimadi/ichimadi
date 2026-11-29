// 화면 흐름. 지금 어느 화면인지는 이 상태 하나가 정한다. 저장은 App이 Store로 하고 결과만 이벤트로 넣는다.
// P3 서울편: 한마디판(board)은 상황 고르기, 상황을 누르면 그 상황의 한마디판(set). 도장첩은 상황마다 한 권, 책장(shelf)에서 고른다.
// 아래 탭 3개: マップ(map) · 福袋(board) · スタンプ帳(shelf).
import type { FirstScreen, Phrase, Profile, Stamp } from '../core/types.ts'
import type { Recommendation } from '../core/recommend.ts'
import { firstScreen } from '../core/session.ts'
import { phrasesOf, setProgress, VENUE_SET } from '../core/seoul.ts'

export type Screen =
  | { kind: 'setup' }
  /** 상황 고르기 (観光 · カフェ …) */
  | { kind: 'board' }
  /** 한 상황의 한마디판 */
  | { kind: 'set'; set: string }
  | { kind: 'opening'; phrase: Phrase }
  /** from: 맞춤 한마디(P4) 결과에서 열었으면 그 결과. 카드에서 뒤로 가면 결과로 돌아간다 */
  | { kind: 'card'; phrase: Phrase; from?: Recommendation }
  | { kind: 'partner'; phrase: Phrase; from?: Recommendation }
  | { kind: 'stamped'; phrase: Phrase }
  /** 도장첩 책장 */
  | { kind: 'shelf' }
  /** マップ 탭: 내 위치와 가게. 가게를 누르면 그 상황의 한마디판 (ui/map.tsx) */
  | { kind: 'map' }
  /** 한 상황의 도장첩 */
  | { kind: 'book'; set: string; closed: boolean }
  /**
   * P4 레벨 진단 2단계 → 결과(추천 1~3개). 홈(상황 고르기)의 버튼으로 들어오고,
   * 도장을 처음 정한 직후에도 한 번 거친다(first: 결과 뒤에 메인(マップ)으로 간다)
   */
  | { kind: 'check'; first?: boolean }
  | { kind: 'recommended'; result: Recommendation; first?: boolean }

/**
 * phrases는 로그인 직후 받아 둔 한마디. 카드는 여기서만 읽으므로 네트워크를 기다리지 않는다.
 * stamps는 아직 서버에 못 보낸 도장도 포함한다. stampNotice는 서버가 받지 않은 도장의 안내 (서버 문구).
 * opened는 이번에 한 번 열어 본 한마디 id. 다시 열 때는 흔들림 없이 바로 카드 (새로고침하면 비지만 도장 받은 것은 계속 바로)
 */
export type Session = {
  accountId: string
  profile: Profile
  stamps: Stamp[]
  phrases: Phrase[]
  screen: Screen
  stampNotice: string | null
  opened: string[]
  /** マップ의 가게 핀으로 상황 한마디판에 들어왔으면 그 가게 id. 쿠폰을 보이고, 뒤로 가기는 マップ로. 탭을 옮기면 지운다 */
  shop?: string
}

/** null이면 로그인 화면 */
export type State = Session | null

export type Event =
  | { type: 'signedIn'; accountId: string; profile: Profile; stamps: Stamp[]; phrases: Phrase[]; first: FirstScreen }
  | { type: 'profileSaved'; profile: Profile }
  /** 상황 고르기(또는 マップ의 가게)에서 상황 하나를 연다 */
  | { type: 'openSet'; set: string; shop?: string }
  | { type: 'openPouch'; phrase: Phrase; instant: boolean }
  | { type: 'pouchOpened' }
  | { type: 'said' }
  | { type: 'again' }
  /** 「알아들었어요」: 서버를 기다리지 않고 기기 시각으로 바로 찍는다 */
  | { type: 'stamped'; at: string }
  /** 서버가 준 도장 목록으로 바꾼다. 어느 화면에서든 (지금 계정 것만) */
  | { type: 'stampsSynced'; accountId: string; stamps: Stamp[] }
  /** 서버가 없는 한마디라고 해서 버린 도장 */
  | { type: 'stampDropped'; accountId: string; phraseId: string; message: string }
  /** 상황 고르기로 */
  | { type: 'toBoard' }
  /** 지금 한마디(또는 도장첩)의 상황 한마디판으로 */
  | { type: 'toSet' }
  | { type: 'toShelf' }
  /** マップ 탭으로 */
  | { type: 'toMap' }
  /** set이 없으면 지금 한마디(또는 상황)의 도장첩 */
  | { type: 'toBook'; set?: string }
  /** 홈의 「わたしに合う一言」, 결과 화면의 「もう一度答える」 */
  | { type: 'openCheck' }
  /** 진단 답으로 추천표에서 찾은 결과 */
  | { type: 'recommendReady'; result: Recommendation }
  /** 결과의 추천 카드를 눌렀다. 복주머니 없이 바로 카드 */
  | { type: 'openRecommended'; phrase: Phrase }
  /** 결과에서 연 카드의 「← おすすめへ」 */
  | { type: 'toResult' }
  /** 첫 진입의 레벨 진단을 마치고 메인(マップ)으로 */
  | { type: 'finishFirstCheck' }
  | { type: 'closeBook' }
  | { type: 'openBook' }
  | { type: 'signOut' }
  /** 브라우저 뒤로 가기 (안드로이드 뒤로 버튼, iOS 스와이프) */
  | { type: 'back' }

/** 상황 고르기보다 깊은 화면. 들어갈 때 브라우저 기록을 하나 쌓아 뒤로 가기가 앱 밖으로 나가지 않게 한다 */
export const isDeep = (screen: Screen) => screen.kind !== 'setup' && screen.kind !== 'board'

/** 한마디가 속한 상황. set이 없으면 행사장 (서버·시드와 같은 규칙) */
const setOf = (phrase: Phrase): string => phrase.set ?? VENUE_SET.code

/** 한마디가 속한 상황의 한마디판 */
const setScreenOf = (phrase: Phrase): Screen => ({ kind: 'set', set: setOf(phrase) })

/** 지금 화면이 가리키는 상황 */
function currentSet(s: Screen): string | undefined {
  switch (s.kind) {
    case 'set':
    case 'book':
      return s.set
    case 'opening':
    case 'card':
    case 'partner':
    case 'stamped':
      return setOf(s.phrase)
    default:
      return undefined
  }
}

/** 맞춤 한마디 결과에서 왔으면 그 표시를 다음 화면에도 넘긴다 (없으면 칸을 만들지 않는다) */
const keepFrom = (from: Recommendation | undefined) => (from ? { from } : {})

/** 뒤로 가기로 한 단계 돌아갈 화면. 카드(결과에서 왔으면 결과)·도장→상황 한마디판, 상대방→카드, 도장첩→책장, 책장·マップ·상황 한마디판→상황 고르기 */
function backFrom(s: Screen): Screen {
  switch (s.kind) {
    case 'partner':
      return { kind: 'card', phrase: s.phrase, ...keepFrom(s.from) }
    case 'card':
      return s.from ? { kind: 'recommended', result: s.from } : setScreenOf(s.phrase)
    case 'opening':
    case 'stamped':
      return setScreenOf(s.phrase)
    case 'book':
      return { kind: 'shelf' }
    case 'set':
    case 'shelf':
    case 'map':
    case 'check':
    case 'recommended':
      return { kind: 'board' }
    default:
      return s
  }
}

/** 지금 화면에서 받을 수 없는 이벤트는 무시하고 같은 상태를 돌려준다. */
export function reduce(state: State, e: Event): State {
  if (e.type === 'signedIn') {
    return { accountId: e.accountId, profile: e.profile, stamps: e.stamps, phrases: e.phrases, screen: { kind: e.first }, stampNotice: null, opened: [] }
  }
  if (!state) return state
  if (e.type === 'signOut') return null
  if (e.type === 'stampsSynced') return e.accountId === state.accountId ? { ...state, stamps: e.stamps } : state
  if (e.type === 'stampDropped') {
    if (e.accountId !== state.accountId) return state
    return { ...state, stamps: state.stamps.filter((st) => st.phraseId !== e.phraseId), stampNotice: e.message }
  }
  const s = state.screen
  const go = (screen: Screen): State => ({ ...state, screen })
  /** 탭·상황 고르기로 옮길 때. マップ 가게 표시를 지운다 */
  const leave = (screen: Screen): State => ({ ...state, screen, shop: undefined })

  switch (e.type) {
    case 'profileSaved':
      if (s.kind !== 'setup') return state
      // 도장을 정했으면 레벨 진단을 한 번 거친 뒤 메인(マップ)으로
      return { ...state, profile: e.profile, screen: firstScreen(e.profile) === 'board' ? { kind: 'check', first: true } : { kind: 'setup' } }
    case 'openSet':
      if ((s.kind !== 'board' && s.kind !== 'map') || phrasesOf(state.phrases, e.set).length === 0) return state
      return { ...state, screen: { kind: 'set', set: e.set }, shop: s.kind === 'map' ? e.shop : undefined }
    case 'openPouch': {
      // 도장첩의 아직인 장, マップ 가게 시트의 한마디에서도 상황 한마디판과 같은 길(복주머니 → 카드)로 간다
      if (s.kind !== 'set' && s.kind !== 'book' && s.kind !== 'map') return state
      const id = e.phrase.id
      const seen = state.opened.includes(id) || state.stamps.some((st) => st.phraseId === id)
      return {
        ...state,
        opened: state.opened.includes(id) ? state.opened : [...state.opened, id],
        screen: e.instant || seen ? { kind: 'card', phrase: e.phrase } : { kind: 'opening', phrase: e.phrase },
      }
    }
    case 'pouchOpened':
      return s.kind === 'opening' ? go({ kind: 'card', phrase: s.phrase }) : state
    case 'said':
      return s.kind === 'card' ? go({ kind: 'partner', phrase: s.phrase, ...keepFrom(s.from) }) : state
    case 'again':
      return s.kind === 'partner' ? go({ kind: 'card', phrase: s.phrase, ...keepFrom(s.from) }) : state
    case 'stamped': {
      if (s.kind !== 'partner') return state
      const has = state.stamps.some((st) => st.phraseId === s.phrase.id)
      const stamps = has ? state.stamps : [...state.stamps, { phraseId: s.phrase.id, at: e.at }]
      return { ...state, stamps, stampNotice: null, screen: { kind: 'stamped', phrase: s.phrase } }
    }
    case 'toBoard':
      return ['set', 'shelf', 'map', 'check', 'recommended'].includes(s.kind) ? leave({ kind: 'board' }) : state
    case 'toSet': {
      if (s.kind !== 'card' && s.kind !== 'stamped' && s.kind !== 'book') return state
      const set = currentSet(s)
      return set ? go({ kind: 'set', set }) : state
    }
    case 'toShelf':
      return s.kind === 'board' || s.kind === 'set' || s.kind === 'book' || s.kind === 'map' ? leave({ kind: 'shelf' }) : state
    case 'toMap':
      return s.kind === 'board' || s.kind === 'set' || s.kind === 'shelf' ? leave({ kind: 'map' }) : state
    case 'toBook': {
      if (s.kind !== 'shelf' && s.kind !== 'set' && s.kind !== 'stamped') return state
      const set = e.set ?? currentSet(s)
      return set && phrasesOf(state.phrases, set).length > 0 ? go({ kind: 'book', set, closed: false }) : state
    }
    case 'openCheck':
      // 첫 진입 결과에서 다시 하면 첫 진입 흐름을 그대로 잇는다
      if (s.kind === 'recommended' && s.first) return go({ kind: 'check', first: true })
      return s.kind === 'board' || s.kind === 'recommended' ? go({ kind: 'check' }) : state
    case 'recommendReady':
      return s.kind === 'check' ? go({ kind: 'recommended', result: e.result, ...(s.first ? { first: true } : {}) }) : state
    case 'openRecommended':
      return s.kind === 'recommended' ? go({ kind: 'card', phrase: e.phrase, from: s.result }) : state
    case 'finishFirstCheck':
      return (s.kind === 'check' || s.kind === 'recommended') && s.first ? go({ kind: 'map' }) : state
    case 'toResult':
      return s.kind === 'card' && s.from ? go({ kind: 'recommended', result: s.from }) : state
    case 'closeBook':
      return s.kind === 'book' && setProgress(state.stamps, state.phrases, s.set).complete ? go({ ...s, closed: true }) : state
    case 'openBook':
      return s.kind === 'book' ? go({ ...s, closed: false }) : state
    case 'back':
      // マップ 가게로 들어온 상황 한마디판은 マップ로 돌아간다
      if (s.kind === 'set' && state.shop) return leave({ kind: 'map' })
      return isDeep(s) ? go(backFrom(s)) : state
  }
}
