// 제휴 가게 쿠폰 (dev, 발표용 확장). 지도 특전 띠의 시트와, 지도에서 제휴 가게로 들어간 상황 한마디판에 같은 모양으로 나온다.
// 그 상황 한마디로 도장을 받기 전에는 잠김, 받으면 열림 → 「店員さんに見せる」 → 점원에게 보이는 한국어 화면
import { useState } from 'react'
import type { Phrase, Stamp } from '../core/types.ts'
import { couponOpen, type Shop } from '../core/places.ts'
import { phrasesOf, setProgress } from '../core/seoul.ts'
import { SetSeal } from './seoul.tsx'
import { JA, PARTNER } from '../i18n.ts'

export function Coupon({ shop, stamps, phrases }: { shop: Shop; stamps: Stamp[]; phrases: Phrase[] }) {
  const [staff, setStaff] = useState(false)
  if (!shop.coupon) return null
  const open = couponOpen(shop, setProgress(stamps, phrases, shop.set).count, phrasesOf(phrases, shop.set).length, stamps.length)

  // 점원에게 보이는 쿠폰 화면 (한국어, 상대방 화면과 같은 규칙)
  if (staff && open) {
    return (
      <div className="staff-coupon" aria-label={PARTNER.couponTitle} lang="ko">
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
      </div>
    )
  }

  return (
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
  )
}
