// 서버 저장. core/types.ts의 Store와 같은 모양이라 main.tsx에서 기기 저장 대신 끼운다.
// 사용자는 토큰으로만 식별하므로 accountId 인자는 쓰지 않는다.
import type { Animal, Profile, Stamp, Store } from '../core/types.ts'
import type { components } from './schema.d.ts'
import { ApiError, isRecord, type ApiClient } from './client.ts'

type Schemas = components['schemas']
const ANIMALS: readonly string[] = ['tiger', 'rabbit', 'magpie', 'bear'] satisfies Schemas['Animal'][]

function parseLogin(v: unknown): Schemas['LoginResponse'] | null {
  if (!isRecord(v)) return null
  const { access_token, account_id, expires_in } = v
  return typeof access_token === 'string' && access_token && typeof account_id === 'string' && account_id && typeof expires_in === 'number'
    ? { access_token, account_id, expires_in, token_type: 'bearer' }
    : null
}

function parseMe(v: unknown): Profile | null {
  if (!isRecord(v)) return null
  const { animal, korean_name } = v
  if (!(animal === null || (typeof animal === 'string' && ANIMALS.includes(animal)))) return null
  if (!(korean_name === null || typeof korean_name === 'string')) return null
  return { animal: animal as Animal | null, koreanName: korean_name }
}

function parseStamps(v: unknown): Stamp[] | null {
  if (!isRecord(v) || !Array.isArray(v.stamps)) return null
  const stamps: Stamp[] = []
  for (const s of v.stamps as unknown[]) {
    if (!isRecord(s) || typeof s.phrase_id !== 'string' || typeof s.stamped_at !== 'string') return null
    if (Number.isNaN(Date.parse(s.stamped_at))) return null
    stamps.push({ phraseId: s.phrase_id, at: s.stamped_at })
  }
  return stamps
}

/**
 * 서버가 게스트 계정을 주지 않는다는 답. 에러가 아니라 "로그인 화면으로"다.
 * 상한(guest_limit_reached)은 사람에게 알려야 해서 여기에 없다 (던져서 서버 문구를 보인다).
 */
const GUEST_REFUSED = ['guest_disabled']
/** 서버가 막아 두었는지 알려고 오래 기다리지 않는다 */
const GUEST_TIMEOUT_MS = 5000

export function createApiStore(client: ApiClient): Store {
  /** 로그인·게스트 시작 번호. 늦게 온 지난 게스트 응답이 그 사이에 로그인한 계정을 덮지 않게 한다 */
  let attempt = 0
  return {
    // 폰 하나를 둘이 쓸 수 있다. 실패해도 이전 사람으로 돌아가지 않게 이전 로그인부터 지운다
    async login(id, password) {
      attempt++
      client.clearAuth()
      const body: Schemas['LoginRequest'] = { login_id: id, password }
      try {
        const r = await client.request('POST', '/auth/login', { body, parse: parseLogin, auth: false })
        client.saveAuth(r.access_token, r.account_id)
        return { accountId: r.account_id }
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null
        throw e
      }
    },
    // 해시도 저장된 로그인도 없이 열었을 때 서버가 계정을 만들어 준다. 비밀번호는 없고 토큰만 기기에 남는다
    async loginAsGuest() {
      const mine = ++attempt
      client.clearAuth()
      try {
        const r = await client.request('POST', '/auth/guest', { parse: parseLogin, auth: false, timeoutMs: GUEST_TIMEOUT_MS })
        // 기다리는 동안 다른 로그인(QR 카드)이 시작됐으면 이 응답은 버린다
        if (mine !== attempt) return null
        client.saveAuth(r.access_token, r.account_id)
        return { accountId: r.account_id }
      } catch (e) {
        // 서버가 꺼 두었거나, 이 API가 아직 없는 서버(404·405: 화면과 서버의 배포 순서가 어긋남)면 조용히 로그인 화면으로
        if (e instanceof ApiError && (GUEST_REFUSED.includes(e.code) || e.status === 404 || e.status === 405)) return null
        throw e
      }
    },
    getProfile: () => client.request('GET', '/me', { parse: parseMe }),
    async saveProfile(_accountId, profile) {
      const body: Schemas['ProfileRequest'] = { animal: profile.animal, korean_name: profile.koreanName }
      await client.request('PUT', '/me/profile', { body, parse: parseMe })
    },
    getStamps: () => client.request('GET', '/me/stamps', { parse: parseStamps }),
    // 받은 시각은 서버 시각이다 (보류 H-1). at은 보내지 않는다
    addStamp(_accountId, phraseId) {
      const body: Schemas['AddStampRequest'] = { phrase_id: phraseId }
      return client.request('POST', '/me/stamps', { body, parse: parseStamps })
    },
  }
}
