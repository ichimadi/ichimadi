// P3 서울편 화면: 상황 고르기(Places), 도장첩 책장(Shelf), 상황 낙관(SetSeal). DESIGN.md §6 「P3 서울편」
import { useId } from 'react'
import type { Phrase, Stamp } from '../core/types.ts'
import { activeSets, setProgress, type SeoulSet } from '../core/seoul.ts'
import { JA } from '../i18n.ts'

/** 상황 낙관 그림. main = 창호지색으로 찍히는 모양, cut = 그 위에 주색으로 비우는 무늬, line = 선 (김 · 젓가락). viewBox 0 0 100 100, 글자 없음 */
const MOTIFS: Record<string, { main: string; cut?: string; line?: string }> = {
  sight: { main: 'M14 32C28 32 40 26 50 14C60 26 72 32 86 32L80 38H20Z M30 38H70V56H30Z M24 56H76V61H24Z', cut: 'M44 44H56V56H44Z' },
  cafe: {
    main: 'M28 28H66V42C66 53 58 60 47 60C36 60 28 53 28 42Z M66 33C75 33 78 38 78 42C78 47 74 51 66 51V46C70 46 72 44 72 42C72 39 70 38 66 38Z',
    line: 'M39 12C35 16 43 19 39 24M50 12C46 16 54 19 50 24',
  },
  shopping: { main: 'M28 28H72L76 60H24Z M38 28C38 14 62 14 62 28H57C57 20 43 20 43 28Z' },
  food: { main: 'M22 34H78C78 50 66 60 50 60C34 60 22 50 22 34Z', line: 'M56 12L46 30M66 14L54 30' },
  convenience: { main: 'M50 12C54 12 57 14 59 18L74 46C77 52 73 60 65 60H35C27 60 23 52 26 46L41 18C43 14 46 12 50 12Z', cut: 'M40 42H60V60H40Z' },
  transit: {
    main: 'M39 12H61A9 9 0 0 1 70 21V45A9 9 0 0 1 61 54H39A9 9 0 0 1 30 45V21A9 9 0 0 1 39 12Z',
    cut: 'M36 18H64V33H36Z M35.5 44A3.5 3.5 0 1 0 42.5 44A3.5 3.5 0 1 0 35.5 44Z M57.5 44A3.5 3.5 0 1 0 64.5 44A3.5 3.5 0 1 0 57.5 44Z',
  },
  /** 행사장(콘텐츠가 들어가기 전 대신 보이는 상황): 복주머니 */
  hackathon: { main: 'M41 15H59V22H41Z M44 22H56L54 27C62 30 68 37 68 45C68 53 60 56 50 56C40 56 32 53 32 45C32 37 38 30 46 27Z' },
}

/**
 * 상황 낙관: 붉은 네모 틀 안의 상황 모양. ratio(0~1)만큼 아래부터 주색이 차오른다. 다 차면 완성.
 * 색은 index.css의 .sseal-* (토큰 --red, --seal-cream)
 */
export function SetSeal({ code, ratio, label }: { code: string; ratio: number; label?: string }) {
  const clip = useId()
  const m = MOTIFS[code] ?? MOTIFS.hackathon
  const h = Math.round(Math.max(0, Math.min(1, ratio)) * 100)
  const art = (filled: boolean) => (
    <g transform="translate(0 14)">
      <path className={filled ? 'sseal-cream' : 'sseal-faint'} d={m.main} />
      {m.cut && filled && <path className="sseal-ink" d={m.cut} />}
      {m.line && <path className={filled ? 'sseal-line' : 'sseal-faint-line'} d={m.line} />}
    </g>
  )
  return (
    <svg className={`sseal${h === 100 ? ' is-full' : ''}`} viewBox="0 0 100 100" {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <defs>
        <clipPath id={clip}>
          <rect x="0" y={100 - h} width="100" height={h} />
        </clipPath>
      </defs>
      <rect className="sseal-ground" x="4" y="4" width="92" height="92" rx="9" />
      {art(false)}
      {h > 0 && (
        <g clipPath={`url(#${clip})`}>
          <rect className="sseal-ink" x="4" y="4" width="92" height="92" rx="9" />
          <rect className="sseal-frame" x="9" y="9" width="82" height="82" rx="5" />
          {art(true)}
        </g>
      )}
    </svg>
  )
}

/** 通じた 화면의 한 줄: 작은 상황 낙관 + 「カフェの印に朱がたまりました 3 / 4」 */
export function SetNote({ set, stamps, phrases }: { set: SeoulSet; stamps: Stamp[]; phrases: Phrase[] }) {
  const p = setProgress(stamps, phrases, set.code)
  return (
    <p className="lit-note set-note">
      <SetSeal code={set.code} ratio={p.ratio} />
      {JA.seoul.filled(set.name, p.count, p.total)}
    </p>
  )
}

/** 상황 고르기: 창 하나 = 상황 하나. 창 안의 상황 낙관이 통한 만큼 차오르고, 다 모으면 창에 불이 켜진다 */
export function Places({
  stamps,
  phrases,
  pending,
  notice,
  onOpen,
  onShelf,
  onRecommend,
}: {
  stamps: Stamp[]
  phrases: Phrase[]
  pending: number
  notice: string | null
  onOpen: (set: string) => void
  onShelf: () => void
  /** P4 「わたしに合う一言」. 상황 창 아래 버튼 하나 (첫 도장 흐름은 그대로) */
  onRecommend: () => void
}) {
  const sets = activeSets(phrases)
  const progress = sets.map((s) => ({ set: s, ...setProgress(stamps, phrases, s.code) }))
  const count = progress.reduce((n, p) => n + p.count, 0)
  const total = progress.reduce((n, p) => n + p.total, 0)
  return (
    <main className="page board">
      <h1 className="brand">{JA.appName}</h1>
      <p className="lit-count">
        {JA.seoul.title} ・ {JA.seoul.lit(count, total)}
      </p>
      {count === 0 && <p className="muted hint">{JA.seoul.hint}</p>}
      {pending > 0 && (
        <p className="pending" role="status">
          {JA.board.pending(pending)}
        </p>
      )}
      {notice && (
        <p className="error" role="alert">
          {notice}
        </p>
      )}
      <ol className="wall">
        {progress.map((p) => (
          <li key={p.set.code}>
            <button className={`win place${p.complete ? ' lit' : ''}`} type="button" onClick={() => onOpen(p.set.code)}>
              <SetSeal code={p.set.code} ratio={p.ratio} label={`${JA.seoul.seal(p.set.name)} ${p.count} / ${p.total}`} />
              <span className="win-label">
                {p.set.name} {p.count}/{p.total}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <button className="btn btn-outline wide recommend-open" type="button" onClick={onRecommend}>
        {JA.board.recommend}
      </button>
      <nav className="tabs">
        <span className="tab is-on" aria-current="page">
          {JA.board.tab}
        </span>
        <button className="tab" type="button" onClick={onShelf}>
          {JA.board.book}
        </button>
      </nav>
    </main>
  )
}

/** 도장첩 책장: 상황마다 한 권, 한 줄로 선다. 책등에 이름과 작은 상황 낙관(차오름). 누르면 그 도장첩 표지 */
export function Shelf({
  stamps,
  phrases,
  onOpen,
  onBack,
}: {
  stamps: Stamp[]
  phrases: Phrase[]
  onOpen: (set: string) => void
  onBack: () => void
}) {
  const progress = activeSets(phrases).map((s) => ({ set: s, ...setProgress(stamps, phrases, s.code) }))
  const done = progress.filter((p) => p.complete).length
  const count = progress.reduce((n, p) => n + p.count, 0)
  const total = progress.reduce((n, p) => n + p.total, 0)
  return (
    <main className="page stack book shelf-page">
      <button className="link back" type="button" onClick={onBack}>
        {JA.book.back}
      </button>
      <h1 className="brand shelf-title">{JA.seoul.shelf}</h1>
      <p className="lit-count">
        {JA.seoul.shelfLit(done, progress.length)} ・ {JA.seoul.lit(count, total)}
      </p>
      <div className="shelf">
        <div className="shelf-top" aria-hidden="true" />
        <div className="shelf-row">
          {progress.map((p) => (
            <button key={p.set.code} className="spine" type="button" onClick={() => onOpen(p.set.code)} aria-label={JA.seoul.openBook(p.set.name)}>
              <span className="spine-label">
                <span className="spine-title">{JA.seoul.bookTitle(p.set.name)}</span>
              </span>
              <SetSeal code={p.set.code} ratio={p.ratio} />
            </button>
          ))}
        </div>
        <div className="shelf-board" aria-hidden="true" />
      </div>
    </main>
  )
}
