import type { LoginHash } from './loginHash.ts'
import type { FirstScreen, Profile } from './types.ts'

export function firstScreen(profile: Profile): FirstScreen {
  return profile.animal !== null && profile.koreanName !== null ? 'board' : 'setup'
}

/** 서버가 만든 게스트 계정의 아이디 접두사. backend `app/models/user.py`의 GUEST_PREFIX와 같다 */
export const GUEST_PREFIX = 'guest-'

/** 게스트 계정은 비밀번호가 없어서 로그아웃하거나 만료되면 다시 들어갈 수 없다 */
export const isGuestAccount = (accountId: string | null): boolean => accountId !== null && accountId.startsWith(GUEST_PREFIX)

/** 앱을 열었을 때 들어가는 방법. qr: QR 카드로 로그인, resume: 저장된 로그인, guest: 게스트 계정을 받는다, login: 로그인 화면 */
export type StartMode = 'qr' | 'resume' | 'guest' | 'login'

/**
 * QR 카드(#login=…)가 있으면 그것이 먼저이고, 없으면 저장된 로그인, 그것도 없으면 게스트 계정(서버가 만들어 줄 때만).
 * 깨진 QR 카드는 로그인 화면에서 안내만 한다. 게스트를 못 쓰면 로그인 화면이다.
 */
export function startMode(qr: LoginHash, savedAccountId: string | null, canGuest: boolean): StartMode {
  if (qr.kind === 'login') return 'qr'
  if (qr.kind === 'malformed') return 'login'
  if (savedAccountId !== null) return 'resume'
  return canGuest ? 'guest' : 'login'
}
