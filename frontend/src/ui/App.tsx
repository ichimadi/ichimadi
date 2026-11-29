import { lazy, Suspense, useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react'
import type { HeardSource, NameGenerator, Phrase, PhraseSource, Stamp, Store } from '../core/types.ts'
import { phrasesOf, seoulSet, setProgress, VENUE_SET } from '../core/seoul.ts'
import { recommend } from '../core/recommend.ts'
import { RECOMMEND_TABLE } from '../data/recommendations.ts'
import { errorMessage } from '../api/client.ts'
import { withPending, type StampOutbox } from '../api/stampOutbox.ts'
import type { LoginHash } from '../core/loginHash.ts'
import type { ThemeControl } from '../core/theme.ts'
import { JA } from '../i18n.ts'
import { startAsGuest as runGuestStart } from '../core/guestStart.ts'
import { firstScreen, isGuestAccount, startMode } from '../core/session.ts'
import { createEnterGate } from './enterGate.ts'
import { isDeep, reduce } from './flow.ts'
import { Eaves, Sky, ThemeToggle } from './hanok.tsx'
import { Coach, GUIDES, type GuideKey } from './coach.tsx'
import { Board, Book, Card, Landing, LoadFailed, Loading, Login, Opening, Partner, Setup, Stamped } from './screens.tsx'
import { Places, SetNote, SetSeal, Shelf } from './seoul.tsx'
import { Check, Recommended } from './recommend.tsx'
import { Coupon } from './coupon.tsx'
import { isPartner, SHOPS } from '../core/places.ts'

/** 지도(Leaflet)는 열 때만 받는다. 첫 화면과 도장까지의 길을 무겁게 하지 않는다 */
const MapScreen = lazy(() => import('./map.tsx').then((m) => ({ default: m.MapScreen })))

/** マップ의 제휴 가게로 들어온 상황 한마디판이면 그 가게 쿠폰 */
function shopCoupon(shopId: string | undefined, set: string, stamps: Stamp[], phrases: Phrase[]) {
  const shop = SHOPS.find((sh) => sh.id === shopId)
  return shop && isPartner(shop) && shop.set === set ? <Coupon key={shop.id} shop={shop} stamps={stamps} phrases={phrases} /> : undefined
}

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/**
 * 로그인한 계정을 새로고침 뒤에도 기억한다. 저장 위치는 main.tsx가 정한다.
 * onExpired: 서버가 로그인을 끊으면(401) 부른다. 화면은 로그인으로 돌아간다.
 */
export type Session = {
  load(): string | null
  save(accountId: string | null): void
  onExpired?(listener: () => void): () => void
}

/** 저장은 store로만 한다 (P-05). 저장이 끝난 결과만 흐름(reduce)에 넣는다. */
export function App({
  store,
  outbox,
  session,
  qrLogin,
  generateNames,
  loadPhrases,
  loadHeard,
  theme,
}: {
  store: Store
  /** 도장 보낼 목록. 화면에 먼저 찍고 저장은 여기서 뒤에 한다 */
  outbox: StampOutbox
  session: Session
  qrLogin: LoginHash
  generateNames: NameGenerator
  loadPhrases: PhraseSource
  /** 「n人に通じました」 (P2 통계). 없으면 그 줄을 보이지 않는다 */
  loadHeard?: HeardSource
  /** 밤·낮 테마. 상대방 화면을 뺀 모든 화면 오른쪽 위에 토글을 둔다 */
  theme: ThemeControl
}) {
  const [state, dispatch] = useReducer(reduce, null)
  /** 로그인 화면 아래 알림 */
  const [notice, setNotice] = useState<string | null>(qrLogin.kind === 'malformed' ? JA.login.qrBroken : null)
  /** 로그인은 됐는데 한마디·내 정보를 못 받은 계정과 그 이유. 다시 시도 화면을 보인다 */
  const [failedLoad, setFailedLoad] = useState<{ accountId: string; message: string } | null>(null)
  /** 서버가 게스트 계정을 만들어 줄 수 있는 연결인가 (오프라인 시연 모드는 아니다) */
  const canGuest = store.loginAsGuest !== undefined
  /** 저장된 로그인을 되살리거나 QR로 로그인하거나 게스트 계정을 받는 중. 그동안 로그인 폼을 보이지 않는다 (다른 사람이 끼어들지 않게) */
  const [restoring, setRestoring] = useState(() => startMode(qrLogin, session.load(), canGuest) !== 'login')
  /** 첫 화면은 늘 랜딩(「はじめる」). 누르기 전에는 로그인·한마디판을 보이지 않는다 (QR 로그인은 그 뒤에서 이미 진행 중) */
  const [entered, setEntered] = useState(false)
  /** 사용법 안내(코치마크). 도장을 처음 정하면 아직 안 본 화면에 들어갈 때마다 한 번씩 */
  const [tour, setTour] = useState<ReadonlySet<GuideKey>>(new Set())
  const gate = useMemo(() => createEnterGate(() => session.load()), [session])
  const handledQr = useRef<LoginHash | null>(null)
  /** 게스트 계정을 받는 중에 QR 카드를 읽으면 그쪽이 먼저다. 시작할 때마다 올려서 지난 시작의 결과를 버린다 */
  const guestRun = useRef(0)
  /** 마지막으로 들어간 계정. 로그아웃·만료 때 게스트였는지 알려고 둔다 (그때는 토큰이 이미 지워져 있다) */
  const lastAccount = useRef<string | null>(null)
  /** signOut·만료는 startAsGuest 보다 위에 있어서 ref 로 잇는다. 게스트를 새로 시작했으면 true */
  const replaceGuest = useRef<() => boolean>(() => false)
  /** 들어가기에 성공하지 못한 채로 게스트를 바꾼 횟수 */
  const replaced = useRef(0)
  const pouchOpened = useCallback(() => dispatch({ type: 'pouchOpened' }), [])
  /** 깊은 화면용으로 쌓은 브라우저 기록이 있는가, 앱이 스스로 되돌린 뒤로 가기인가 */
  const pushed = useRef(false)
  const ignorePop = useRef(false)
  /** 한마디 id → 통한 사람 수. 상황 한마디판에 들어갈 때마다 뒤에서 새로 받는다. 한마디판은 이것을 기다리지 않는다 */
  const [heard, setHeard] = useState<Map<string, number> | null>(null)
  const onSet = state?.screen.kind === 'set' ? state.screen.set : null
  useEffect(() => {
    if (!onSet || !loadHeard) return
    let live = true
    loadHeard()
      .then((m) => live && setHeard(m))
      .catch(() => {
        // 통계를 못 받으면 그 줄만 안 보인다
      })
    return () => {
      live = false
    }
  }, [onSet, loadHeard])

  // 한마디판보다 깊은 화면에 있는 동안 브라우저 기록을 하나 쌓아 둔다. 앱 안 버튼으로 나오면 그 기록을 되돌린다
  const deep = state !== null && isDeep(state.screen)
  useEffect(() => {
    if (deep && !pushed.current) {
      history.pushState({ ichimadi: 'deep' }, '')
      pushed.current = true
    } else if (!deep && pushed.current) {
      pushed.current = false
      ignorePop.current = true
      history.back()
    }
  }, [deep, state?.screen])

  useEffect(() => {
    const onPop = () => {
      if (ignorePop.current) {
        ignorePop.current = false
        return
      }
      if (!pushed.current) return
      // 뒤로 가기가 쌓아 둔 기록을 썼다. 한 단계 돌아가고, 아직 깊으면 위 effect가 다시 쌓는다
      pushed.current = false
      dispatch({ type: 'back' })
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(
    () =>
      outbox.subscribe((e) =>
        dispatch(
          e.kind === 'synced'
            ? { type: 'stampsSynced', accountId: e.accountId, stamps: e.stamps }
            : { type: 'stampDropped', accountId: e.accountId, phraseId: e.phraseId, message: e.message },
        ),
      ),
    [outbox],
  )

  useEffect(
    () =>
      session.onExpired?.(() => {
        gate.cancel()
        outbox.stop()
        setFailedLoad(null)
        setRestoring(false)
        dispatch({ type: 'signOut' })
        // 게스트였으면 새 게스트 계정으로 바꾸고, 아니면 다시 로그인하라는 안내를 보인다
        if (!replaceGuest.current()) setNotice(JA.login.expired)
      }),
    [session, gate, outbox],
  )

  /** 한마디판에 필요한 것(내 정보, 도장, 한마디)을 한 번에 받아 들어간다. 한마디는 이때만 받는다 */
  const enter = useCallback(
    async (accountId: string) => {
      const current = gate.begin(accountId)
      lastAccount.current = accountId
      try {
        const [profile, stamps, phrases] = await Promise.all([store.getProfile(accountId), store.getStamps(accountId), loadPhrases()])
        if (!current()) return
        setFailedLoad(null)
        setNotice(null)
        replaced.current = 0
        // 아직 못 보낸 도장도 찍힌 것으로 보이고, 들어오자마자 다시 보낸다
        dispatch({ type: 'signedIn', accountId, profile, stamps: withPending(stamps, outbox.pending(accountId)), phrases, first: firstScreen(profile) })
        outbox.start(accountId)
      } catch (e) {
        // 로그인이 끊겨서(401) 실패했으면 current()가 false다. 로그인 화면이 맞다
        if (current()) setFailedLoad({ accountId, message: errorMessage(e, JA.load.lead) })
      } finally {
        if (current()) setRestoring(false)
      }
    },
    [store, loadPhrases, gate, outbox],
  )

  /** 실패하면 보여 줄 문구, 성공하면 null */
  const login = useCallback(
    async (id: string, password: string): Promise<string | null> => {
      try {
        const r = await store.login(id, password)
        if (!r) return JA.login.failed
        session.save(r.accountId)
        await enter(r.accountId)
        return null
      } catch (e) {
        return errorMessage(e)
      }
    },
    [store, session, enter],
  )

  /** 카드도 저장된 로그인도 없이 열었다(또는 게스트가 로그아웃했다): 서버가 게스트 계정을 만들어 주면 바로 들어가고, 안 되면 로그인 화면 */
  const startAsGuest = useCallback(() => {
    const run = ++guestRun.current
    return runGuestStart({
      loginAsGuest: async () => (await store.loginAsGuest?.()) ?? null,
      superseded: () => run !== guestRun.current, // 그 사이 QR 카드를 읽었다. 그쪽이 화면을 맡는다
      enter: (accountId) => {
        session.save(accountId)
        return enter(accountId)
      },
      giveUp: (failure) => {
        if (failure) setNotice(errorMessage(failure))
        setRestoring(false)
      },
    })
  }, [store, session, enter])

  useEffect(() => {
    // 게스트는 비밀번호가 없어서 로그아웃·만료 뒤에 다시 들어갈 수 없다. 새 게스트 계정으로 바꿔 준다
    replaceGuest.current = () => {
      // 새 게스트 계정까지 바로 거절되는 이상한 경우에 끝없이 만들지 않도록, 들어가기에 성공하기 전에는 두 번까지만 바꾼다
      if (!canGuest || !isGuestAccount(lastAccount.current) || replaced.current >= 2) return false
      replaced.current++
      setRestoring(true)
      void startAsGuest()
      return true
    }
  }, [canGuest, startAsGuest])

  useEffect(() => {
    // 같은 QR은 한 번만 쓴다 (StrictMode가 effect를 두 번 부른다)
    if (handledQr.current === qrLogin) return
    handledQr.current = qrLogin
    // QR 카드로 열었으면 저장된 로그인보다 카드가 먼저다. 깨진 QR이면 로그인 화면에 알림만 둔다
    if (qrLogin.kind === 'login') {
      // 게스트 계정을 받는 중이었다면 그 결과는 버린다
      guestRun.current++
      // 열린 탭에서 다른 QR을 읽은 경우: 지금 사람을 먼저 내보낸다
      gate.cancel()
      outbox.stop()
      session.save(null)
      setFailedLoad(null)
      setRestoring(true)
      dispatch({ type: 'signOut' })
      login(qrLogin.id, qrLogin.password).then((message) => {
        setNotice(message)
        if (message) setRestoring(false)
      })
    } else if (qrLogin.kind === 'malformed') {
      setNotice(JA.login.qrBroken)
    } else {
      // 카드가 없다: 저장된 로그인으로 들어가고, 그것도 없으면 게스트 계정을 받는다
      const accountId = session.load()
      const mode = startMode(qrLogin, accountId, canGuest)
      if (mode === 'resume' && accountId) enter(accountId)
      else if (mode === 'guest') startAsGuest()
    }
  }, [session, qrLogin, login, enter, startAsGuest, canGuest, gate, outbox])

  /**
   * 모든 화면 공통 무대: 뒤에 하늘, 맨 위에 처마, 오른쪽 위에 낮·밤 토글.
   * 달·해(orb)는 한마디판과 로그인에만. 상대방 화면은 상대가 누르는 화면이라 토글을 두지 않는다
   */
  const scene = (screen: ReactNode, { orb = false, toggle = true, coach = null as ReactNode } = {}) => (
    <>
      <Sky orb={orb} />
      <Eaves />
      {toggle && <ThemeToggle theme={theme} />}
      {screen}
      {coach}
    </>
  )

  if (!entered) return scene(<Landing onStart={() => setEntered(true)} />, { orb: true })
  if (failedLoad) return scene(<LoadFailed message={failedLoad.message} onRetry={() => enter(failedLoad.accountId)} />)
  if (!state) return restoring ? scene(<Loading />) : scene(<Login onSubmit={login} notice={notice} />, { orb: true })

  const { accountId, profile, stamps, phrases, screen, stampNotice } = state

  const openCheck = () => dispatch({ type: 'openCheck' })

  const saveProfile = async (next: typeof profile) => {
    try {
      await store.saveProfile(accountId, next)
      dispatch({ type: 'profileSaved', profile: next })
      setTour(new Set(Object.keys(GUIDES) as GuideKey[]))
      return null
    } catch (e) {
      return errorMessage(e)
    }
  }

  /** 이 화면의 안내를 아직 안 봤으면 덮어 보인다. 닫으면 다시 나오지 않는다 */
  const coach = (key: GuideKey) =>
    tour.has(key) && (
      <Coach
        guide={GUIDES[key]}
        onClose={() =>
          setTour((t) => {
            const next = new Set(t)
            next.delete(key)
            return next
          })
        }
      />
    )

  switch (screen.kind) {
    case 'setup':
      return scene(<Setup generateNames={generateNames} onConfirm={saveProfile} />)
    case 'board':
      return scene(
        <Places
          stamps={stamps}
          phrases={phrases}
          pending={outbox.pending(accountId).length}
          notice={stampNotice}
          onOpen={(set) => dispatch({ type: 'openSet', set })}
          onShelf={() => dispatch({ type: 'toShelf' })}
          onMap={() => dispatch({ type: 'toMap' })}
        />,
        { orb: true, coach: coach('board') },
      )
    case 'map':
      return scene(
        <Suspense fallback={<Loading />}>
          <MapScreen
            stamps={stamps}
            phrases={phrases}
            onOpen={(set) => dispatch({ type: 'openSet', set })}
            onShop={(shop) => dispatch({ type: 'openSet', set: shop.set, shop: shop.id })}
            onPhrase={(phrase) => dispatch({ type: 'openPouch', phrase, instant: reducedMotion() })}
            onPouch={() => dispatch({ type: 'toBoard' })}
            onBook={() => dispatch({ type: 'toShelf' })}
          />
        </Suspense>,
      )
    case 'set':
      return scene(
        <Board
          profile={profile}
          stamps={stamps}
          phrases={phrasesOf(phrases, screen.set)}
          pending={outbox.pending(accountId).length}
          notice={stampNotice}
          title={seoulSet(screen.set)?.name ?? JA.appName}
          numbered={false}
          heard={heard}
          onBack={() => dispatch(state.shop ? { type: 'back' } : { type: 'toBoard' })}
          backLabel={state.shop ? JA.map.backToMap : undefined}
          coupon={shopCoupon(state.shop, screen.set, stamps, phrases)}
          onOpen={(phrase) => dispatch({ type: 'openPouch', phrase, instant: reducedMotion() })}
          // 아래 탭 スタンプ帳은 언제나 책장으로 (지금 상황의 책으로 바로 들어가지 않는다)
          onBook={() => dispatch({ type: 'toShelf' })}
          onMap={() => dispatch({ type: 'toMap' })}
        />,
      )
    case 'shelf':
      return scene(
        <Shelf
          stamps={stamps}
          phrases={phrases}
          onOpen={(set) => dispatch({ type: 'toBook', set })}
          onMap={() => dispatch({ type: 'toMap' })}
          onPouch={() => dispatch({ type: 'toBoard' })}
        />,
      )
    case 'check':
      return scene(
        <Check
          onBack={screen.first ? undefined : () => dispatch({ type: 'toBoard' })}
          // 추천표(번들)에서 찾으므로 네트워크를 기다리지 않는다 (ADR-006)
          onSubmit={(answers) => dispatch({ type: 'recommendReady', result: recommend(answers, phrases, RECOMMEND_TABLE) })}
        />,
      )
    case 'recommended':
      return scene(
        <Recommended
          result={screen.result}
          stamps={stamps}
          onOpen={(phrase) => dispatch({ type: 'openRecommended', phrase })}
          onRetry={openCheck}
          onBack={() => dispatch({ type: 'toBoard' })}
          onNext={screen.first ? () => dispatch({ type: 'finishFirstCheck' }) : undefined}
        />,
      )
    case 'opening':
      return scene(<Opening onOpened={pouchOpened} />)
    case 'card':
      return scene(
        <Card
          phrase={screen.phrase}
          stamp={stamps.find((s) => s.phraseId === screen.phrase.id)}
          onSaid={() => dispatch({ type: 'said' })}
          onBack={() => dispatch(screen.from ? { type: 'toResult' } : { type: 'toSet' })}
          backLabel={screen.from ? JA.card.backToResult : undefined}
        />,
        { coach: coach('card') },
      )
    case 'partner':
      return scene(
        <Partner
          phrase={screen.phrase}
          onAgain={() => dispatch({ type: 'again' })}
          onOk={() => {
            const at = new Date()
            dispatch({ type: 'stamped', at: at.toISOString() })
            outbox.add(accountId, screen.phrase.id, at)
          }}
        />,
        { toggle: false, coach: coach('partner') },
      )
    case 'stamped': {
      const set = seoulSet(screen.phrase.set ?? 'hackathon')
      return scene(
        <Stamped
          phrase={screen.phrase}
          profile={profile}
          stamps={stamps}
          phrases={phrasesOf(phrases, set?.code ?? 'hackathon')}
          note={set && <SetNote set={set} stamps={stamps} phrases={phrases} />}
          onBook={() => dispatch({ type: 'toBook' })}
          onBoard={() => dispatch({ type: 'toSet' })}
        />,
        { coach: coach('stamped') },
      )
    }
    case 'book': {
      const set = seoulSet(screen.set)
      const name = set?.name ?? JA.appName
      return scene(
        <Book
          key={screen.set}
          profile={profile}
          stamps={stamps}
          phrases={phrasesOf(phrases, screen.set)}
          title={JA.seoul.bookTitle(name)}
          coverSeal={<SetSeal code={screen.set} ratio={setProgress(stamps, phrases, screen.set).ratio} label={JA.seoul.seal(name)} />}
          backLabel={JA.seoul.toShelf}
          green={screen.set === VENUE_SET.code}
          onBack={() => dispatch({ type: 'toShelf' })}
          onTry={(phrase) => dispatch({ type: 'openPouch', phrase, instant: true })}
        />,
        { coach: coach('book') },
      )
    }
  }
}
