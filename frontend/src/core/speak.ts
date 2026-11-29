type Voice = { lang: string }
type Utterance = { lang: string; rate: number; voice: Voice | null; onend?: (() => void) | null; onerror?: (() => void) | null }

export type SpeechEnv = {
  speechSynthesis?: {
    speaking: boolean
    pending: boolean
    speak(u: Utterance): void
    cancel(): void
    resume(): void
    getVoices(): Voice[]
  }
  SpeechSynthesisUtterance?: new (text: string) => Utterance
}

const browser = globalThis as unknown as SpeechEnv

export function canSpeak(env: SpeechEnv = browser): boolean {
  return Boolean(env.speechSynthesis && env.SpeechSynthesisUtterance)
}

/** onEnd: 다 읽었거나 실패했을 때 (버튼의 「再生中」 표시를 끈다) */
export function speakKorean(text: string, env: SpeechEnv = browser, onEnd?: () => void): boolean {
  const { speechSynthesis, SpeechSynthesisUtterance } = env
  if (!speechSynthesis || !SpeechSynthesisUtterance) return false
  // iOS Safari는 cancel() 바로 뒤의 speak()를 빠뜨릴 때가 있다. 읽는 중일 때만 멈춘다.
  // setTimeout으로 띄우면 탭 밖 호출이 되어 iOS에서 소리가 안 나므로 쓰지 않는다
  if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = 'ko-KR'
  utterance.rate = 0.7
  const voice = speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith('ko'))
  if (voice) utterance.voice = voice
  if (onEnd) {
    utterance.onend = onEnd
    utterance.onerror = onEnd
  }
  speechSynthesis.speak(utterance)
  // iOS에서 엔진이 일시정지 상태로 남아 있으면 speak()가 소리 없이 쌓이기만 한다. 멈춰 있지 않으면 아무 일도 없다
  speechSynthesis.resume()
  return true
}
