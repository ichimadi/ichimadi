// マップ 탭: 처마 → 「イチマディ」 → 안내 → 지도 칸 → 아래 탭. DESIGN.md §6 「P3 서울편」
import type { Phrase, Stamp } from '../core/types.ts'
import { JA } from '../i18n.ts'
import { Tabs } from './parts.tsx'

/** 지도 칸이 받는 것. 도장과 한마디(set 칸 = 상황)로 어느 상황에 불이 켜졌는지 그릴 수 있다 (core/seoul.ts의 activeSets · setProgress) */
export type MapSlotProps = {
  stamps: Stamp[]
  phrases: Phrase[]
}

/**
 * 지도 칸. 지금은 비어 있는 자리(「マップ（準備中）」)만 보인다.
 * TODO(지도 담당): 이 함수 안을 지도로 바꾼다. 나무 틀(.map-frame)은 MapScreen이 그리므로 여기는 안쪽만 채운다.
 */
export function MapSlot(_props: MapSlotProps) {
  return (
    <div className="map-slot">
      <svg width="44" height="44" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z" />
        <path d="M9 4v14M15 6v14" />
      </svg>
      <span className="map-slot-title">{JA.map.slot}</span>
      <span className="map-slot-soon">{JA.map.soon}</span>
    </div>
  )
}

export function MapScreen({ stamps, phrases, onPouch, onBook }: MapSlotProps & { onPouch: () => void; onBook: () => void }) {
  return (
    <main className="page board">
      <h1 className="brand">{JA.appName}</h1>
      <p className="muted hint">{JA.map.hint}</p>
      <section className="map-frame" aria-label={JA.map.slot}>
        <MapSlot stamps={stamps} phrases={phrases} />
      </section>
      <Tabs on="map" onPouch={onPouch} onBook={onBook} />
    </main>
  )
}
