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

/** 아래 탭 3개: マップ · 福袋 · スタンプ帳. 지금 탭(on)은 누를 수 없는 글자, 나머지는 버튼 */
export type TabName = 'map' | 'pouch' | 'book'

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
          <span key={t.name} className={`tab${t.name === on ? ' is-on' : ''}`} aria-current={t.name === on ? 'page' : undefined}>
            {t.label}
          </span>
        ) : (
          <button key={t.name} className="tab" type="button" onClick={t.go}>
            {t.label}
          </button>
        ),
      )}
    </nav>
  )
}
