// 게스트 계정을 받아 들어가는 순서 (App 밖으로 뗀 로직). 밀려난 시작은 아무것도 하지 않는다
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startAsGuest } from '../src/core/guestStart.ts'

function run(loginAsGuest: () => Promise<{ accountId: string } | null>, superseded = () => false) {
  const calls: string[] = []
  const done = startAsGuest({
    loginAsGuest,
    superseded,
    enter: async (accountId) => void calls.push(`enter:${accountId}`),
    giveUp: (failure) => void calls.push(`giveUp:${failure === null ? 'null' : String(failure)}`),
  })
  return { calls, done }
}

test('계정을 받으면 그 계정으로 들어간다', async () => {
  const r = run(async () => ({ accountId: 'guest-0a1b2c3d4e5f' }))
  await r.done
  assert.deepEqual(r.calls, ['enter:guest-0a1b2c3d4e5f'])
})

test('서버가 막아 두었으면(null) 이유를 알리지 않고 로그인 화면으로', async () => {
  const r = run(async () => null)
  await r.done
  assert.deepEqual(r.calls, ['giveUp:null'])
})

test('통신 실패 등은 이유와 함께 로그인 화면으로', async () => {
  const r = run(async () => {
    throw new Error('offline')
  })
  await r.done
  assert.deepEqual(r.calls, ['giveUp:Error: offline'])
})

test('기다리는 동안 QR 카드를 읽었으면(밀려났으면) 성공이든 실패든 아무것도 하지 않는다', async () => {
  let release: () => void = () => {}
  const late = new Promise<void>((r) => (release = r))
  for (const outcome of ['ok', 'refused', 'fail'] as const) {
    let pushed = false
    const r = run(
      async () => {
        await late
        if (outcome === 'fail') throw new Error('offline')
        return outcome === 'ok' ? { accountId: 'guest-0a1b2c3d4e5f' } : null
      },
      () => pushed,
    )
    pushed = true // 기다리는 사이에 다른 시작이 끼어들었다
    release()
    await r.done
    assert.deepEqual(r.calls, [], outcome)
  }
})
