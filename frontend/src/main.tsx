/// <reference types="vite/client" />
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createApiClient } from './api/client.ts'
import { createApiNameGenerator } from './api/names.ts'
import { createApiPhraseSource } from './api/phrases.ts'
import { createApiHeardSource } from './api/stats.ts'
import { createStampOutbox, type StampOutbox } from './api/stampOutbox.ts'
import { createApiStore } from './api/store.ts'
import { parseLoginHash, type LoginHash } from './core/loginHash.ts'
import { temporaryNameGenerator } from './core/nameGenerator.ts'
import { openStorage, type KeyValueStorage } from './core/store.ts'
import { createTheme } from './core/theme.ts'
import type { HeardSource, NameGenerator, PhraseSource, Store } from './core/types.ts'
import { App, type Session } from './ui/App.tsx'
import './index.css'

/** loadHeard: 「n人に通じました」 통계. 오프라인 시연 모드에는 없다 */
export type Mode = { store: Store; outbox: StampOutbox; session: Session; generateNames: NameGenerator; loadPhrases: PhraseSource; loadHeard?: HeardSource }

/** 기본: 같은 출처의 /api. 로그인 토큰과 받은 한마디는 기기에 남긴다 */
function apiMode(storage: KeyValueStorage): Mode {
  const client = createApiClient({ fetch: (input, init) => fetch(input, init), storage })
  const store = createApiStore(client)
  return {
    store,
    outbox: createStampOutbox({ storage, send: store.addStamp, currentAccount: () => client.accountId() }),
    session: {
      load: () => client.accountId(),
      // 로그인할 때 토큰은 store가 저장한다. 여기서는 로그아웃만 한다
      save: (accountId) => {
        if (accountId === null) client.clearAuth()
      },
      onExpired: (listener) => client.onUnauthorized(listener),
    },
    generateNames: createApiNameGenerator(client, temporaryNameGenerator),
    // P3 서울편: 활성 카테고리 전부를 받아 화면이 상황(set)별로 나눈다
    loadPhrases: createApiPhraseSource(client, storage, null),
    loadHeard: createApiHeardSource(client),
  }
}

const storage = openStorage(() => window.localStorage)
// 낮(기본)·밤 테마. 그리기 전에 <html data-theme>을 걸어 깜빡이지 않게 한다
const theme = createTheme(storage, (t) => {
  document.documentElement.dataset.theme = t
})
// 오프라인 시연 모드는 따로 불러온다. 서버 모드 빌드에서는 이 갈래가 통째로 빠진다
const mode: Promise<Mode> =
  import.meta.env.VITE_STORE === 'local'
    ? import('./localMode.ts').then((m) => m.localMode(storage))
    : Promise.resolve(apiMode(storage))

// QR 카드로 열면 주소 끝에 비밀번호가 있다. 읽은 즉시 주소에서 지운다 (성공·실패와 상관없이)
function readQrLogin() {
  const qrLogin = parseLoginHash(window.location.hash)
  if (qrLogin.kind !== 'none') history.replaceState(history.state, '', window.location.pathname + window.location.search)
  return qrLogin
}

const qrLogin = readQrLogin()

mode.then((m) => {
  const root = createRoot(document.getElementById('root')!)
  const render = (q: LoginHash) =>
    root.render(
      <StrictMode>
        <App {...m} theme={theme} qrLogin={q} />
      </StrictMode>,
    )
  render(qrLogin)
  // 이미 열린 탭에서 다른 QR 카드를 읽으면 주소의 해시만 바뀐다. 다시 읽어 그 계정으로 로그인한다
  window.addEventListener('hashchange', () => {
    const next = readQrLogin()
    if (next.kind !== 'none') render(next)
  })
})
