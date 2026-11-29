// 지도 (dev, 발표용 확장): 가게 데이터와 지도 가운데 규칙
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { couponOpen, DEMO_CENTER, distanceM, isPartner, mapCenter, NEAR_M, SHOPS } from '../src/core/places.ts'
import { SEOUL_SETS } from '../src/core/seoul.ts'

const hangul = /[가-힣]/

test('가게마다 서울편 상황이 있고 id는 겹치지 않는다', () => {
  const codes = new Set(SEOUL_SETS.map((s) => s.code))
  for (const s of SHOPS) assert.ok(codes.has(s.set), s.id)
  assert.equal(new Set(SHOPS.map((s) => s.id)).size, SHOPS.length)
})

test('쿠폰: 일본어 문구에는 한글이 없고, 점원용 문구는 한국어다. 제휴업체와 일반 가게가 둘 다 있다', () => {
  for (const s of SHOPS.filter(isPartner)) {
    assert.doesNotMatch(s.coupon!.title + s.coupon!.detail, hangul, s.id)
    assert.match(s.coupon!.staffKo, hangul, s.id)
  }
  assert.ok(SHOPS.some(isPartner))
  assert.ok(SHOPS.some((s) => !isPartner(s)))
})

test('가게는 모두 시연 지역 안에 있다', () => {
  for (const s of SHOPS) assert.ok(distanceM(s, DEMO_CENTER) < 1000, s.id)
})

test('지도 가운데: 위치를 모르거나 멀면 시연 지역, 가까우면 내 위치', () => {
  assert.deepEqual(mapCenter(null), DEMO_CENTER)
  const busan = { lat: 35.1796, lng: 129.0756 }
  assert.deepEqual(mapCenter(busan), DEMO_CENTER)
  const near = { lat: DEMO_CENTER.lat + 0.005, lng: DEMO_CENTER.lng }
  assert.ok(distanceM(near, DEMO_CENTER) < NEAR_M)
  assert.deepEqual(mapCenter(near), near)
})

test('거리: 명동역과 서울역은 2km 남짓', () => {
  const d = distanceM({ lat: 37.5609, lng: 126.9863 }, { lat: 37.5547, lng: 126.9707 })
  assert.ok(d > 1300 && d < 2000, String(d))
})

test('쿠폰은 그 상황 도장이 있으면 열린다. 상황 한마디가 없을 때는 아무 도장이나', () => {
  const partner = SHOPS.find(isPartner)!
  const plain = SHOPS.find((s) => !isPartner(s))!
  assert.equal(couponOpen(partner, 0, 4, 3), false)
  assert.equal(couponOpen(partner, 1, 4, 1), true)
  assert.equal(couponOpen(partner, 0, 0, 0), false)
  assert.equal(couponOpen(partner, 0, 0, 2), true)
  assert.equal(couponOpen(plain, 3, 4, 3), false)
})
