// 지도 (dev, 발표용 확장): 내 위치 + 가게. 제휴업체는 상황 낙관 핀, 일반 가게는 작은 점.
// 가게를 누르면 아래 시트에 그 가게 상황의 한마디가 보이고, 버튼으로 그 상황 한마디판에 간다.
// 지도는 Leaflet + OSM 타일 (키 없음). 흑백 + 반투명으로 눌러 테마 배경색이 비치게 한다. 가게는 core/places.ts에 적어 둔 시연용 몇 곳.
import { useEffect, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Phrase, Stamp } from '../core/types.ts'
import { DEMO_CENTER, distanceM, isPartner, mapCenter, NEAR_M, SHOPS, type LatLng, type Shop } from '../core/places.ts'
import { phrasesOf, seoulSet, setProgress } from '../core/seoul.ts'
import { SetSeal } from './seoul.tsx'
import { JA } from '../i18n.ts'

type Where = { kind: 'locating' } | { kind: 'here'; at: LatLng } | { kind: 'far'; at: LatLng } | { kind: 'unknown' }

/** 시트에 미리 보이는 한마디 수 */
const PREVIEW = 3

/**
 * 타일은 OSM 표준 한 판(키 없음). 색은 CSS(--map-tiles)로 흑백 + 반투명으로 눌러서 배경색이 비치게 한다.
 * CARTO 글자 없는 판은 이제 키가 필요하고(워터마크), Esri 회색판은 명동 확대에서 비어 있어서 쓰지 않는다
 */
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'

export function MapScreen({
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
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const me = useRef<L.CircleMarker | null>(null)
  const [where, setWhere] = useState<Where>(() => ('geolocation' in navigator ? { kind: 'locating' } : { kind: 'unknown' }))
  const [picked, setPicked] = useState<Shop | null>(null)

  // 지도와 가게 핀. 핀 안의 그림은 React로 그린다 (상황 낙관 재사용)
  useEffect(() => {
    if (!box.current) return
    const m = L.map(box.current, { zoomControl: false, attributionControl: true }).setView([DEMO_CENTER.lat, DEMO_CENTER.lng], 17)
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(m)
    const roots: Root[] = []
    for (const shop of SHOPS) {
      const partner = isPartner(shop)
      const size = partner ? 40 : 20
      const icon = L.divIcon({ className: partner ? 'pin pin-partner' : 'pin pin-shop', iconSize: [size, size], html: '' })
      const marker = L.marker([shop.lat, shop.lng], { icon, title: shop.name, keyboard: true, zIndexOffset: partner ? 100 : 0 }).addTo(m)
      marker.on('click', () => setPicked(shop))
      const el = marker.getElement()
      if (el) {
        el.setAttribute('aria-label', shop.name)
        const root = createRoot(el)
        root.render(
          <>
            {partner ? <SetSeal code={shop.set} ratio={1} /> : <span className="pin-dot" />}
            <span className="pin-name" lang="ko">
              {shop.name}
            </span>
          </>,
        )
        roots.push(root)
      }
    }
    m.on('click', () => setPicked(null))
    map.current = m
    return () => {
      // 언마운트 중 렌더 경고를 피하려고 다음 틱에 정리
      const old = roots.splice(0)
      queueMicrotask(() => old.forEach((r) => r.unmount()))
      m.remove()
      map.current = null
      me.current = null
    }
  }, [])

  // 내 위치. 시연 지역에서 멀면 점만 찍고 지도는 시연 지역에 둔다
  useEffect(() => {
    if (!('geolocation' in navigator)) return
    let first = true
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const at = { lat: pos.coords.latitude, lng: pos.coords.longitude }
        const near = distanceM(at, DEMO_CENTER) <= NEAR_M
        setWhere(near ? { kind: 'here', at } : { kind: 'far', at })
        const m = map.current
        if (!m) return
        if (me.current) me.current.setLatLng([at.lat, at.lng])
        else me.current = L.circleMarker([at.lat, at.lng], { radius: 8, className: 'pin-me', weight: 3 }).addTo(m)
        if (first) {
          const c = mapCenter(at)
          m.setView([c.lat, c.lng], 17)
          first = false
        }
      },
      () => setWhere({ kind: 'unknown' }),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    )
    return () => navigator.geolocation.clearWatch(id)
  }, [])

  const toMe = () => {
    if (where.kind === 'here') map.current?.setView([where.at.lat, where.at.lng], 17)
  }

  const status =
    where.kind === 'locating' ? JA.map.locating : where.kind === 'far' ? JA.map.far : where.kind === 'unknown' ? JA.map.unknown : JA.map.demo
  return (
    <main className="page map-page">
      <header className="map-head">
        <button className="link back" type="button" onClick={onBack}>
          {JA.seoul.toPlaces}
        </button>
        <h1 className="brand map-title">{JA.map.title}</h1>
      </header>
      <div className="map-wrap">
        <div ref={box} className="map" />
        <p className="map-status" role="status">
          {status}
        </p>
        <p className="map-legend">
          <span className="legend-partner" aria-hidden="true" /> {JA.map.partner}
          <span className="legend-shop" aria-hidden="true" /> {JA.map.shop}
        </p>
        {where.kind === 'here' && (
          <button className="map-me" type="button" onClick={toMe} aria-label={JA.map.toMe}>
            <span aria-hidden="true" />
          </button>
        )}
      </div>
      {picked && <ShopSheet shop={picked} stamps={stamps} phrases={phrases} onOpen={onOpen} onClose={() => setPicked(null)} />}
    </main>
  )
}

function ShopSheet({
  shop,
  stamps,
  phrases,
  onOpen,
  onClose,
}: {
  shop: Shop
  stamps: Stamp[]
  phrases: Phrase[]
  onOpen: (set: string) => void
  onClose: () => void
}) {
  const set = seoulSet(shop.set)
  const name = set?.name ?? shop.set
  const list = phrasesOf(phrases, shop.set)
  const p = setProgress(stamps, phrases, shop.set)
  return (
    <section className="shop-sheet" aria-label={shop.name}>
      <button className="link sheet-close" type="button" onClick={onClose}>
        {JA.map.close}
      </button>
      <div className="sheet-head">
        <SetSeal code={shop.set} ratio={p.ratio} label={JA.seoul.seal(name)} />
        <div>
          <p className="shop-name" lang="ko">
            {shop.name}
          </p>
          <p className="muted">
            {name}
            {isPartner(shop) && ` ・ ${JA.map.partner}`}
          </p>
        </div>
      </div>
      {shop.perk && (
        <p className="shop-perk">
          <strong>{JA.map.perk}</strong> {shop.perk}
        </p>
      )}
      {list.length === 0 ? (
        <p className="muted">{JA.map.empty}</p>
      ) : (
        <>
          <ul className="sheet-phrases">
            {list.slice(0, PREVIEW).map((ph) => (
              <li key={ph.id}>
                <span className="ko" lang="ko">
                  {ph.ko}
                </span>
                <span className="muted">{ph.ja}</span>
              </li>
            ))}
          </ul>
          <button className="btn" type="button" onClick={() => onOpen(shop.set)}>
            {JA.map.open(name)}
          </button>
        </>
      )}
    </section>
  )
}
