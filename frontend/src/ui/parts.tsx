import type { ReactNode } from 'react'
import { JA } from '../i18n.ts'

/** 복주머니. 뚜껑(p-lid)은 열기 화면에서 CSS로 들어 올린다. */
export function Pouch({ className = '' }: { className?: string }) {
  return (
    <svg className={`pouch ${className}`} viewBox="0 0 120 140" aria-hidden="true">
      <path className="p-body" d="M22 62 Q8 124 60 134 Q112 124 98 62 Q92 50 60 50 Q28 50 22 62 Z" />
      <circle className="p-line" cx="60" cy="96" r="22" />
      <text className="p-text" x="60" y="107" textAnchor="middle">
        복
      </text>
      <g className="p-lid">
        <path className="p-top" d="M36 52 Q26 30 42 18 Q50 32 60 18 Q70 32 78 18 Q94 30 84 52 Z" />
        <rect className="p-gold" x="34" y="46" width="52" height="9" rx="4.5" />
        <path className="p-line" d="M60 55 q-10 14 -16 24 M60 55 q10 14 16 24" />
      </g>
    </svg>
  )
}

/** 아래 탭 3개: マップ · 福袋 · スタンプ帳. 아이콘만 보이고 이름은 aria-label로 읽힌다. 지금 탭(on)은 누를 수 없다 */
export type TabName = 'map' | 'pouch' | 'book'

const TAB_ICONS: Record<TabName, ReactNode> = {
  // 접힌 지도
  map: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20Z" />
      <path d="M9 4v13.5M15 6.5V20" />
    </svg>
  ),
  // 복주머니
  pouch: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8.5 8.5C5 11 4.5 15.5 6 18c1.3 2.2 3.6 3 6 3s4.7-.8 6-3c1.5-2.5 1-7-2.5-9.5" />
      <path d="M8 8.5h8M9 8.5C7.8 6 8.5 4 10 3.5c.8 1 1.3 1.5 2 1.5s1.2-.5 2-1.5C15.5 4 16.2 6 15 8.5" />
      <circle cx="12" cy="15" r="2.6" />
    </svg>
  ),
  // 실로 맨 옛 책
  book: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="3" width="15" height="18" rx="1.5" />
      <path d="M8.5 3v18M5 7h3.5M5 12h3.5M5 17h3.5M12.5 7h4v8h-4Z" />
    </svg>
  ),
}

export function Tabs({ on, onMap, onPouch, onBook }: { on: TabName; onMap?: () => void; onPouch?: () => void; onBook?: () => void }) {
  const tabs: { name: TabName; label: string; go?: () => void }[] = [
    { name: 'map', label: JA.board.map, go: onMap },
    { name: 'pouch', label: JA.board.tab, go: onPouch },
    { name: 'book', label: JA.board.book, go: onBook },
  ]
  return (
    <nav className="tabs">
      {tabs.map((t) =>
        t.name === on || !t.go ? (
          <span
            key={t.name}
            className={`tab${t.name === on ? ' is-on' : ''}`}
            role="img"
            aria-label={t.label}
            aria-current={t.name === on ? 'page' : undefined}
          >
            {TAB_ICONS[t.name]}
          </span>
        ) : (
          <button key={t.name} className="tab" type="button" aria-label={t.label} onClick={t.go}>
            {TAB_ICONS[t.name]}
          </button>
        ),
      )}
    </nav>
  )
}
