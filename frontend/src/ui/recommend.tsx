// P4 레벨 진단 · 맞춤 한마디 화면. 한마디판의 「わたしに合う一言」에서만 들어온다 (첫 진입 흐름에는 없다).
// 이유 문구는 서버의 reason_code를 고정 문구로 바꿔 보여 준다. 생성된 글은 화면에 나오지 않는다.
import { useState } from 'react'
import type { Stamp } from '../core/types.ts'
import { PLACE_CODES, type Answer, type Answers, type PoolPhrase, type Recommendation } from '../core/recommend.ts'
import { JA } from '../i18n.ts'
import { Pouch } from './parts.tsx'

const ANSWERS: Answer[] = [0, 1, 2]

function OneOf({ id, title, options, value, onPick }: { id: string; title: string; options: string[]; value: Answer | null; onPick: (a: Answer) => void }) {
  return (
    <div className="question" role="radiogroup" aria-labelledby={id}>
      <p className="label" id={id}>
        {title}
      </p>
      <div className="choices">
        {ANSWERS.map((a) => (
          <button key={a} type="button" role="radio" aria-checked={value === a} className={`choice${value === a ? ' is-picked' : ''}`} onClick={() => onPick(a)}>
            {options[a]}
          </button>
        ))}
      </div>
    </div>
  )
}

/** 진단 3문항. 모두 고르면 보낼 수 있다 (3번은 하나 이상) */
export function Check({ onSubmit, onBack }: { onSubmit: (answers: Answers) => void; onBack: () => void }) {
  const [hangul, setHangul] = useState<Answer | null>(null)
  const [korean, setKorean] = useState<Answer | null>(null)
  const [places, setPlaces] = useState<string[]>([])
  const toggle = (code: string) => setPlaces((ps) => (ps.includes(code) ? ps.filter((p) => p !== code) : [...ps, code]))
  const ready = hangul !== null && korean !== null && places.length > 0
  return (
    <main className="page stack check">
      <button className="link back" type="button" onClick={onBack}>
        {JA.check.back}
      </button>
      <h2>{JA.check.title}</h2>
      <p className="muted">{JA.check.lead}</p>
      <OneOf id="q-hangul" title={JA.check.hangul} options={JA.check.hangulOptions} value={hangul} onPick={setHangul} />
      <OneOf id="q-korean" title={JA.check.korean} options={JA.check.koreanOptions} value={korean} onPick={setKorean} />
      <div className="question" role="group" aria-labelledby="q-places">
        <p className="label" id="q-places">
          {JA.check.places}
          <span className="question-hint">{JA.check.placesHint}</span>
        </p>
        <div className="choices choices-2">
          {PLACE_CODES.map((code) => {
            const on = places.includes(code)
            return (
              <button key={code} type="button" aria-pressed={on} className={`choice${on ? ' is-picked' : ''}`} onClick={() => toggle(code)}>
                {JA.check.place[code]}
              </button>
            )
          })}
        </div>
      </div>
      <button
        className="btn btn-bottom"
        type="button"
        disabled={!ready}
        onClick={() => {
          if (hangul !== null && korean !== null && places.length > 0) onSubmit({ hangul, korean, places })
        }}
      >
        {JA.check.submit}
      </button>
    </main>
  )
}

/** 고르는 중. 서버는 최대 5초까지 기다리고 넘으면 기기에서 고른다 (api/recommend.ts) */
export function Recommending() {
  return (
    <main className="page center stack">
      <Pouch className="pouch-big" />
      <p className="muted" aria-live="polite">
        {JA.recommend.busy}
      </p>
    </main>
  )
}

/** 결과: 레벨 + 추천 카드 3개. 카드를 누르면 기존 카드 → 상대방 → 도장 흐름 */
export function Recommended({
  result,
  stamps,
  onOpen,
  onRetry,
  onBack,
}: {
  result: Recommendation
  stamps: Stamp[]
  onOpen: (phrase: PoolPhrase) => void
  onRetry: () => void
  onBack: () => void
}) {
  const i = result.level - 1
  return (
    <main className="page stack result" data-source={result.source}>
      <button className="link back" type="button" onClick={onBack}>
        {JA.recommend.back}
      </button>
      <div className="level">
        <p className="label">{JA.recommend.yourLevel}</p>
        <h2 className="level-title">
          <span className="level-no">{JA.recommend.level(result.level)}</span>
          {JA.recommend.levelName[i]}
        </h2>
        <p className="muted">{JA.recommend.levelLead[i]}</p>
      </div>
      <p className="muted">{JA.recommend.lead}</p>
      <ol className="picks">
        {result.items.map(({ phrase, reason }) => {
          const done = stamps.some((s) => s.phraseId === phrase.id)
          return (
            <li key={phrase.id}>
              <button className="pick" type="button" onClick={() => onOpen(phrase)}>
                <span className="pick-top">
                  <span className="pick-place">{JA.check.place[phrase.setCode] ?? phrase.label}</span>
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
    </main>
  )
}
