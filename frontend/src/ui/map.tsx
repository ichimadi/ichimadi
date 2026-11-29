// 지도 (dev, 발표용 확장): 내 위치 + 가게. 제휴업체는 금테 상황 낙관 핀 + 「特典」, 일반 가게는 작은 점.
// 가게 핀을 누르면 그 상황 한마디판(福袋 탭에서 상황을 누른 것과 같다). 아래 특전 띠를 누르면 시트. 제휴업체는 쿠폰(그 상황 한마디가 통하면 열림 → 점원에게 보이는 한국어 화면), 일반 가게는 한마디만.
// 지도 아래에는 특전 있는 가게 띠. 누르면 그 가게로 지도가 옮겨 가고 시트가 열린다.
// 아래 탭(#21)의 マップ 칸. 지도는 Leaflet + OSM 타일 (키 없음). 흑백 + 반투명으로 눌러 테마 배경색이 비치게 한다. 가게는 core/places.ts에 적어 둔 시연용 몇 곳.
import { useEffect, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Phrase, Stamp } from '../core/types.ts'
import { couponOpen, DEMO_CENTER, distanceM, isPartner, mapCenter, NEAR_M, SHOPS, type LatLng, type Shop } from '../core/places.ts'
import { phrasesOf, seoulSet, setProgress } from '../core/seoul.ts'
import { SetSeal } from './seoul.tsx'
import { JA, PARTNER } from '../i18n.ts'
import { Tabs } from './parts.tsx'

type Where = { kind: 'locating' } | { kind: 'here'; at: LatLng } | { kind: 'far'; at: LatLng } | { kind: 'unknown' }

/** 시트에 미리 보이는 한마디 수 */
const PREVIEW = 3

/**
 * 타일은 OSM 표준 한 판(키 없음). 색은 CSS(--map-tiles)로 흑백 + 반투명으로 눌러서 배경색이 비치게 한다.
 * CARTO 글자 없는 판은 이제 키가 필요하고(워터마크), Esri 회색판은 명동 확대에서 비어 있어서 쓰지 않는다
 */
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'

const PARTNERS = SHOPS.filter(isPartner)

export function MapScreen({
  stamps,
  phrases,
  onOpen,
  onPhrase,
  onPouch,
  onBook,
}: {
  stamps: Stamp[]
  phrases: Phrase[]
  onOpen: (set: string) => void
  /** 시트의 한마디를 누르면 상황 한마디판에서 복주머니를 누른 것과 같은 카드로 */
  onPhrase: (phrase: Phrase) => void
  onPouch: () => void
  onBook: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const me = useRef<L.CircleMarker | null>(null)
  const pins = useRef(new Map<string, HTMLElement>())
  const [where, setWhere] = useState<Where>(() => ('geolocation' in navigator ? { kind: 'locating' } : { kind: 'unknown' }))
  const [picked, setPicked] = useState<Shop | null>(null)
  // 핀은 처음 한 번만 만들므로 최신 onOpen을 ref로 읽는다
  const openSet = useRef(onOpen)
  openSet.current = onOpen

  // 지도와 가게 핀. 핀 안의 그림은 React로 그린다 (상황 낙관 재사용)
  useEffect(() => {
    if (!box.current) return
    const m = L.map(box.current, { zoomControl: false, attributionControl: true }).setView([DEMO_CENTER.lat, DEMO_CENTER.lng], 17)
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(m)
    const roots: Root[] = []
    for (const shop of SHOPS) {
      const partner = isPartner(shop)
      const size = partner ? 52 : 14
      const icon = L.divIcon({ className: partner ? 'pin pin-partner' : 'pin pin-shop', iconSize: [size, size], html: '' })
      const marker = L.marker([shop.lat, shop.lng], { icon, title: shop.name, keyboard: true, zIndexOffset: partner ? 1000 : 0 }).addTo(m)
      // 가게 핀을 누르면 福袋 탭에서 그 상황(観光·カフェ…)을 누른 것과 같은 상황 한마디판으로
      marker.on('click', () => openSet.current(shop.set))
      const el = marker.getElement()
      if (el) {
        el.setAttribute('aria-label', `${shop.name} ${partner ? JA.map.partner : JA.map.shop}`)
        pins.current.set(shop.id, el)
        const root = createRoot(el)
        root.render(
          partner ? (
            <>
              <span className="pin-perk">{JA.map.perk}</span>
              <span className="pin-ring">
                <SetSeal code={shop.set} ratio={1} />
              </span>
              <span className="pin-name" lang="ko">
                {shop.name}
              </span>
            </>
          ) : (
            <>
              <span className="pin-dot" />
              <span className="pin-name" lang="ko">
                {shop.name}
              </span>
            </>
          ),
        )
        roots.push(root)
      }
    }
    m.on('click', () => setPicked(null))
    map.current = m
    const pinMap = pins.current
    return () => {
      // 언마운트 중 렌더 경고를 피하려고 다음 틱에 정리
      const old = roots.splice(0)
      queueMicrotask(() => old.forEach((r) => r.unmount()))
      pinMap.clear()
      m.remove()
      map.current = null
      me.current = null
    }
  }, [])

  // 고른 가게 핀 강조
  useEffect(() => {
    for (const [id, el] of pins.current) el.classList.toggle('is-picked', id === picked?.id)
  }, [picked])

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

  /** 특전 띠에서 고르면 지도를 그 가게로 옮기고 시트를 연다 */
  const pickFromStrip = (shop: Shop) => {
    map.current?.panTo([shop.lat, shop.lng])
    setPicked(shop)
  }

  const status =
    where.kind === 'locating' ? JA.map.locating : where.kind === 'far' ? JA.map.far : where.kind === 'unknown' ? JA.map.unknown : JA.map.demo
  return (
    <main className="page map-page">
      <header className="map-head">
        <h1 className="brand map-title">{JA.map.title}</h1>
      </header>
      <div className="map-wrap">
        <div ref={box} className="map" />
        <p className="map-status" role="status">
          {status}
        </p>
        {where.kind === 'here' && (
          <button className="map-me" type="button" onClick={toMe} aria-label={JA.map.toMe}>
            <span aria-hidden="true" />
          </button>
        )}
      </div>
      <section className="perk-strip" aria-label={JA.map.strip(PARTNERS.length)}>
        <p className="perk-strip-title">{JA.map.strip(PARTNERS.length)}</p>
        <div className="perk-cards">
          {PARTNERS.map((shop) => (
            <button
              key={shop.id}
              type="button"
              className={`perk-card${picked?.id === shop.id ? ' is-picked' : ''}`}
              onClick={() => pickFromStrip(shop)}
            >
              <SetSeal code={shop.set} ratio={1} />
              <span className="perk-card-text">
                <span className="perk-card-name" lang="ko">
                  {shop.name}
                </span>
                <span className="perk-card-title">{shop.coupon!.title}</span>
              </span>
            </button>
          ))}
        </div>
      </section>
      <Tabs on="map" onPouch={onPouch} onBook={onBook} />
      {picked && <ShopSheet key={picked.id} shop={picked} stamps={stamps} phrases={phrases} onOpen={onOpen} onPhrase={onPhrase} onClose={() => setPicked(null)} />}
    </main>
  )
}

function ShopSheet({
  shop,
  stamps,
  phrases,
  onOpen,
  onPhrase,
  onClose,
}: {
  shop: Shop
  stamps: Stamp[]
  phrases: Phrase[]
  onOpen: (set: string) => void
  onPhrase: (phrase: Phrase) => void
  onClose: () => void
}) {
  const [staff, setStaff] = useState(false)
  const set = seoulSet(shop.set)
  const name = set?.name ?? shop.set
  const list = phrasesOf(phrases, shop.set)
  const p = setProgress(stamps, phrases, shop.set)
  const partner = isPartner(shop)
  const open = couponOpen(shop, p.count, list.length, stamps.length)

  // 점원에게 보이는 쿠폰 화면 (한국어, 상대방 화면과 같은 규칙)
  if (staff && shop.coupon) {
    return (
      <section className="shop-sheet is-partner staff-coupon" aria-label={PARTNER.couponTitle} lang="ko">
        <button className="link sheet-close" type="button" onClick={() => setStaff(false)} lang="ja">
          {JA.map.backFromStaff}
        </button>
        <div className="ticket is-open">
          <p className="ticket-brand">{PARTNER.couponTitle}</p>
          <p className="staff-shop">{shop.name}</p>
          <p className="staff-perk">{shop.coupon.staffKo}</p>
          <p className="staff-lead">{PARTNER.couponLead}</p>
          <span className="ticket-stamp" aria-hidden="true">
            <SetSeal code={shop.set} ratio={1} />
          </span>
        </div>
      </section>
    )
  }

  return (
    <section className={`shop-sheet${partner ? ' is-partner' : ''}`} aria-label={shop.name}>
      <button className="link sheet-close" type="button" onClick={onClose}>
        {JA.map.close}
      </button>
      <div className="sheet-head">
        <SetSeal code={shop.set} ratio={partner ? 1 : p.ratio} label={JA.seoul.seal(name)} />
        <div>
          <p className="shop-name" lang="ko">
            {shop.name}
          </p>
          <p className="shop-kind">
            {name}
            {partner ? <span className="kind-partner">{JA.map.partner}</span> : <span className="kind-plain">{JA.map.shop}</span>}
          </p>
        </div>
      </div>
      {shop.coupon ? (
        <div className={`ticket${open ? ' is-open' : ''}`}>
          <p className="ticket-brand">{JA.map.coupon}</p>
          <p className="ticket-title">{shop.coupon.title}</p>
          <p className="ticket-detail">{open ? shop.coupon.detail : JA.map.locked}</p>
          {open ? (
            <button className="btn ticket-btn" type="button" onClick={() => setStaff(true)}>
              {JA.map.showStaff}
            </button>
          ) : (
            <span className="ticket-lock" aria-hidden="true" />
          )}
        </div>
      ) : (
        <p className="plain-note">{JA.map.plainNote}</p>
      )}
      {list.length === 0 ? (
        <p className="muted">{JA.map.empty}</p>
      ) : (
        <>
          <ul className="sheet-phrases">
            {list.slice(0, PREVIEW).map((ph) => (
              <li key={ph.id}>
                <button className="sheet-phrase" type="button" onClick={() => onPhrase(ph)}>
                  <span className="ko" lang="ko">
                    {ph.ko}
                  </span>
                  <span className="muted">{ph.ja}</span>
                </button>
              </li>
            ))}
          </ul>
          <button className={partner && !open ? 'btn' : 'btn btn-quiet'} type="button" onClick={() => onOpen(shop.set)}>
            {JA.map.open(name)}
          </button>
        </>
      )}
    </section>
  )
}
