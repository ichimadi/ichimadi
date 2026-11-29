// 게스트 계정을 받아 들어가는 순서. 화면 코드(App)에서 떼어 두어 따로 검사한다 (enterGate.ts처럼).
export type GuestStart = {
  /** Store.loginAsGuest. 서버가 막아 두었으면 null, 통신이 안 되면 던진다 */
  loginAsGuest: () => Promise<{ accountId: string } | null>
  /** 이 시작이 밀려났는가: 기다리는 동안 QR 카드를 읽었으면 true. 그러면 아무것도 하지 않는다 */
  superseded: () => boolean
  /** 들어간다: 내 정보·도장·한마디를 받아 한마디판(또는 설정)으로 */
  enter: (accountId: string) => Promise<void>
  /** 못 들어갔다: 로그인 화면으로. failure 는 던져진 이유이고, 서버가 막은 것(null)이면 이유를 알리지 않는다 */
  giveUp: (failure: unknown) => void
}

export async function startAsGuest({ loginAsGuest, superseded, enter, giveUp }: GuestStart): Promise<void> {
  let accountId: string | null = null
  let failure: unknown = null
  try {
    accountId = (await loginAsGuest())?.accountId ?? null
  } catch (e) {
    failure = e
  }
  if (superseded()) return
  if (accountId) return enter(accountId)
  giveUp(failure)
}
