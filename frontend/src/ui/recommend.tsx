// P4 레벨 진단 · 맞춤 한마디 화면. 도장을 처음 정한 직후에 한 번 들어오고, 결과 뒤 マップ로 간다.
// 이유 문구는 추천표의 reason_code를 고정 문구로 바꿔 보여 준다. 생성된 글은 화면에 나오지 않는다.
import { useState } from 'react'
import type { Phrase, Stamp } from '../core/types.ts'
import { COMPANIONS, PURPOSES, type Answers, type Companion, type Purpose, type Recommendation } from '../core/recommend.ts'
import { JA } from '../i18n.ts'
import { KNOWN_WORDS } from '../data/levelCheck.ts'

type Step = 'basic' | 'words'

/**
 * 진단 2단계. ① 목적·동행(선택) → ② 知ってる韓国語(아는 단어 탭).
 * 레벨은 ② 탭 결과를 묶음별로 세어 규칙이 정한다(core/recommend.ts levelOfProfile, 가짜 단어로 과장 보정)(core/recommend.ts skillOf). 결과는 추천표에서 찾으므로 기다리지 않는다
 */
/** onBack이 없으면(첫 진입) 1단계에 뒤로 가기를 두지 않는다 */
export function Check({ onSubmit, onBack }: { onSubmit: (answers: Answers) => void; onBack?: () => void }) {
  const [step, setStep] = useState<Step>('basic')
  const [purpose, setPurpose] = useState<Purpose | null>(null)
  const [companion, setCompanion] = useState<Companion | null>(null)
  const [known, setKnown] = useState<number[]>([])

  const back = () => (step === 'basic' ? onBack?.() : setStep('basic'))
  const toggleWord = (i: number) => setKnown((ks) => (ks.includes(i) ? ks.filter((k) => k !== i) : [...ks, i]))
  const submit = () => {
    if (purpose === null || companion === null) return
    onSubmit({ purpose, companion, tapped: known.map((i) => KNOWN_WORDS[i]) })
  }

  return (
    <main className="page stack check">
      {(step === 'words' || onBack) && (
        <button className="link back" type="button" onClick={back}>
          {step === 'basic' ? JA.check.back : JA.check.prev}
        </button>
      )}
      <p className="label check-step">{JA.check.step(step === 'basic' ? 1 : 2)}</p>
      {step === 'basic' && (
        <>
          <h2>{JA.check.title}</h2>
          <p className="muted">{JA.check.lead}</p>
          <div className="question" role="radiogroup" aria-labelledby="q-purpose">
            <p className="label" id="q-purpose">
              {JA.check.purpose}
            </p>
            <div className="choices choices-2">
              {PURPOSES.map((code) => (
                <button key={code} type="button" role="radio" aria-checked={purpose === code} className={`choice${purpose === code ? ' is-picked' : ''}`} onClick={() => setPurpose(code)}>
                  {JA.check.purposeOptions[code]}
                </button>
              ))}
            </div>
          </div>
          <div className="question" role="radiogroup" aria-labelledby="q-companion">
            <p className="label" id="q-companion">
              {JA.check.companion}
            </p>
            <div className="choices choices-2">
              {COMPANIONS.map((code) => (
                <button key={code} type="button" role="radio" aria-checked={companion === code} className={`choice${companion === code ? ' is-picked' : ''}`} onClick={() => setCompanion(code)}>
                  {JA.check.companionOptions[code]}
                </button>
              ))}
            </div>
          </div>
          <button className="btn btn-bottom" type="button" disabled={purpose === null || companion === null} onClick={() => setStep('words')}>
            {JA.check.next}
          </button>
        </>
      )}
      {step === 'words' && (
        <>
          <h2>{JA.check.wordsTitle}</h2>
          <p className="muted">{JA.check.wordsLead}</p>
          <div className="choices choices-2" role="group" aria-label={JA.check.wordsTitle}>
            {KNOWN_WORDS.map((w, i) => {
              const on = known.includes(i)
              return (
                <button key={w.ko} type="button" aria-pressed={on} className={`choice word${on ? ' is-picked' : ''}`} onClick={() => toggleWord(i)}>
                  <span className="word-ko" lang="ko">
                    {w.ko}
                  </span>
                  <span className="word-kana">{w.kana}</span>
                </button>
              )
            })}
          </div>
          <button className="btn btn-bottom" type="button" onClick={submit}>
            {known.length === 0 ? JA.check.wordsNone : JA.check.submit}
          </button>
        </>
      )}
    </main>
  )
}

/** 결과: 레벨 + 추천 카드 3개(쉬운 것부터). 카드를 누르면 기존 카드 → 상대방 → 도장 흐름 */
export function Recommended({
  result,
  stamps,
  onOpen,
  onRetry,
  onBack,
  onNext,
}: {
  result: Recommendation
  stamps: Stamp[]
  onOpen: (phrase: Phrase) => void
  onRetry: () => void
  onBack: () => void
  /** 첫 진입: 뒤로 가기 대신 아래에 「マップへ進む」 */
  onNext?: () => void
}) {
  const i = result.level - 1
  return (
    <main className="page stack result">
      {!onNext && (
        <button className="link back" type="button" onClick={onBack}>
          {JA.recommend.back}
        </button>
      )}
      <div className="level">
        <p className="label">{JA.recommend.yourLevel}</p>
        <h2 className="level-title">
          <span className="level-no">{JA.recommend.level(result.level)}</span>
          {JA.recommend.levelName[i]}
        </h2>
        <p className="muted">{JA.recommend.levelLead[i]}</p>
        <p className="profile">{JA.recommend.profile(result.profile)}</p>
      </div>
      <p className="muted">{JA.recommend.lead}</p>
      <ol className="picks">
        {result.items.map(({ phrase, reason }) => {
          const done = stamps.some((s) => s.phraseId === phrase.id)
          return (
            <li key={phrase.id}>
              <button className="pick" type="button" onClick={() => onOpen(phrase)}>
                <span className="pick-top">
                  <span className="pick-place">{phrase.label}</span>
                  {done && <span className="pick-done">{JA.recommend.done}</span>}
                </span>
                <span className="pick-ko" lang="ko">
                  {phrase.ko}
                </span>
                <span className="pick-kana">{phrase.kana}</span>
                <span className="pick-ja">{phrase.ja}</span>
                <span className="pick-reason">{JA.recommend.reason[reason]}</span>
              </button>
            </li>
          )
        })}
      </ol>
      <button className="link" type="button" onClick={onRetry}>
        {JA.recommend.retry}
      </button>
      {onNext && (
        <button className="btn btn-bottom" type="button" onClick={onNext}>
          {JA.recommend.toMain}
        </button>
      )}
    </main>
  )
}
