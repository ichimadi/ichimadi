// W-07 (H-07): 듣기. 가짜 음성 엔진으로 설정값을 본다. 실제 소리는 W-10에서 기기로
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canSpeak, speakKorean } from '../src/core/speak.ts'

function fakeEnv(voices: { lang: string; name: string }[] = [], state = { speaking: false, pending: false }) {
  const spoken: any[] = []
  const calls: string[] = []
  class Utterance {
    lang = ''
    rate = 1
    voice: unknown = null
    text: string
    constructor(text: string) {
      this.text = text
    }
  }
  return {
    spoken,
    calls,
    env: {
      speechSynthesis: {
        ...state,
        speak: (u: unknown) => {
          calls.push('speak')
          spoken.push(u)
        },
        cancel: () => void calls.push('cancel'),
        resume: () => void calls.push('resume'),
        getVoices: () => voices,
      },
      SpeechSynthesisUtterance: Utterance,
    },
  }
}

test('엔진이 없으면 지원 안 함, 읽지 않음', () => {
  assert.equal(canSpeak({}), false)
  assert.equal(speakKorean('안녕하세요', {}), false)
})
test('ko-KR, 속도 0.7로 읽는다', () => {
  const f = fakeEnv()
  assert.equal(canSpeak(f.env), true)
  assert.equal(speakKorean('어떤 앱인가요?', f.env), true)
  assert.equal(f.spoken.length, 1)
  assert.equal(f.spoken[0].text, '어떤 앱인가요?')
  assert.equal(f.spoken[0].lang, 'ko-KR')
  assert.equal(f.spoken[0].rate, 0.7)
})
test('읽는 중이 아니면 cancel하지 않는다 (iOS: cancel 직후 speak 누락)', () => {
  const f = fakeEnv()
  speakKorean('감사합니다', f.env)
  assert.deepEqual(f.calls, ['speak', 'resume'])
})
test('읽는 중이거나 대기 중이면 앞의 것을 멈추고 읽는다', () => {
  for (const state of [
    { speaking: true, pending: false },
    { speaking: false, pending: true },
  ]) {
    const f = fakeEnv([], state)
    speakKorean('감사합니다', f.env)
    assert.deepEqual(f.calls, ['cancel', 'speak', 'resume'])
  }
})
test('한국어 목소리가 있으면 그 목소리를 고른다', () => {
  const ko = { lang: 'ko-KR', name: 'Yuna' }
  const f = fakeEnv([{ lang: 'ja-JP', name: 'Kyoko' }, ko])
  speakKorean('감사합니다', f.env)
  assert.equal(f.spoken[0].voice, ko)
})

test('다 읽거나 실패하면 onEnd를 부른다 (버튼의 再生中 표시를 끈다)', () => {
  const f = fakeEnv()
  let ended = 0
  speakKorean('안녕하세요', f.env as any, () => ended++)
  f.spoken[0].onend()
  f.spoken[0].onerror()
  assert.equal(ended, 2)
})
