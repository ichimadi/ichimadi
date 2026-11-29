// 사용법 안내(코치마크). 화면을 어둡게 덮고, 실제 버튼만 밝게 남긴 채 옆에 짧은 설명을 단다
import { useLayoutEffect, useState } from 'react'
import { JA } from '../i18n.ts'

/** sel: 밝게 남길 요소. text: [앞, 강조, 뒤] (없으면 밝히기만). below: 설명을 요소 아래에 (기본은 위). end: 오른쪽 정렬 */
export type Mark = { sel: string; text?: readonly [string, string, string]; below?: boolean; end?: boolean }

type Box = { x: number; y: number; w: number; h: number }
const PAD = 6

/** guide: 밝게 남길 요소들과 「閉じる」 위치. 기본은 왼쪽 위, 그 자리를 밝혀야 하면 right(오른쪽 위)·bottom(아래 가운데) */
export type Guide = { marks: readonly Mark[]; close?: 'right' | 'bottom' }

export function Coach({ guide: { marks, close }, onClose }: { guide: Guide; onClose: () => void }) {
  const [boxes, setBoxes] = useState<(Box | null)[]>([])
  const [vh, setVh] = useState(0)

  useLayoutEffect(() => {
    const measure = () => {
      setVh(window.innerHeight)
      setBoxes(
        marks.map((m) => {
          const r = document.querySelector(m.sel)?.getBoundingClientRect()
          return r ? { x: r.left - PAD, y: r.top - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 } : null
        }),
      )
    }
    measure()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [marks])

  return (
    <div className="coach" role="dialog" aria-modal="true" aria-label={JA.guide.title} onClick={onClose}>
      <svg className="coach-dim" aria-hidden="true">
        <defs>
          <mask id="coach-holes">
            <rect width="100%" height="100%" fill="#fff" />
            {boxes.map((b, i) => b && <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} rx="16" fill="#000" />)}
          </mask>
        </defs>
        <rect width="100%" height="100%" mask="url(#coach-holes)" />
      </svg>
      {boxes.map((b, i) => {
        const m = marks[i]
        if (!b || !m.text) return null
        const style = m.below ? { top: b.y + b.h + 8 } : { bottom: vh - b.y + 8 }
        return (
          <p key={i} className={`coach-note${m.below ? ' is-below' : ''}${m.end ? ' is-end' : ''}`} style={style}>
            <span className="coach-arrow" aria-hidden="true">
              {m.below ? '↑' : '↓'}
            </span>
            <span>
              {m.text[0]}
              <b>{m.text[1]}</b>
              {m.text[2]}
            </span>
          </p>
        )
      })}
      <button className={`coach-close${close ? ` is-${close}` : ''}`} type="button" onClick={onClose}>
        {JA.guide.close}
      </button>
    </div>
  )
}

/** 도장을 처음 정한 뒤 화면마다 한 번씩 보이는 안내 */
export const GUIDES = {
  board: {
    marks: [
      { sel: '.theme-toggle', text: JA.guide.theme, below: true, end: true },
      { sel: '.wall li:first-child .win', text: JA.guide.window, below: true },
      { sel: '.tabs .tab:last-child', text: JA.guide.book },
    ],
  },
  card: {
    marks: [
      { sel: '.say', text: JA.guide.say, below: true },
      { sel: '.btn-bottom', text: JA.guide.said },
    ],
  },
  partner: {
    marks: [
      { sel: '.partner-show', text: JA.guide.partnerShow, below: true },
      { sel: '.partner-ok', text: JA.guide.partnerOk },
      { sel: '.partner-again' },
    ],
    close: 'right',
  },
  stamped: {
    marks: [
      { sel: '.stamped-actions .btn:first-child', text: JA.guide.toBoard },
      { sel: '.stamped-actions .btn-outline', text: JA.guide.toBook, below: true },
    ],
  },
  book: {
    marks: [
      { sel: '.tome', text: JA.guide.tome, below: true },
    ],
    close: 'bottom',
  },
} satisfies Record<string, Guide>

export type GuideKey = keyof typeof GUIDES
