// 지도 MVP: 지도 위 가게와 제휴 혜택. 화면 코드 없음.
// MVP라서 가게는 시연 지역(명동) 몇 곳을 여기 적어 둔다. 가게마다 상황(set)이 있어서 누르면 그 상황의 한마디로 간다.
// 가게 이름은 실제 상호가 아닌 시연용 이름이다 (역·성당 같은 공공 장소만 실제 이름).

export type Shop = {
  id: string
  /** 간판 이름 (한국어, 관광객이 거리에서 보는 글자 그대로) */
  name: string
  /** 이 가게에서 쓰는 상황. core/seoul.ts SEOUL_SETS의 code */
  set: string
  lat: number
  lng: number
  /** 제휴업체면 혜택 (일본어). 없으면 일반 가게 */
  perk?: string
}

export type LatLng = { lat: number; lng: number }

/** 시연 지역 가운데 (명동역 근처) */
export const DEMO_CENTER: LatLng = { lat: 37.5622, lng: 126.9856 }

export const SHOPS: readonly Shop[] = [
  { id: 'cafe-hanmogeum', name: '카페 한모금', set: 'cafe', lat: 37.5631, lng: 126.9846, perk: 'ひとことで注文するとサイズアップ無料' },
  { id: 'food-kalguksu', name: '골목 칼국수', set: 'food', lat: 37.5627, lng: 126.9864, perk: 'ひとことで注文すると餃子ひと皿サービス' },
  { id: 'shop-daon', name: '다온 화장품', set: 'shopping', lat: 37.5614, lng: 126.9851, perk: 'ひとことで話しかけるとサンプルをプレゼント' },
  { id: 'cafe-sonamu', name: '카페 소나무', set: 'cafe', lat: 37.5618, lng: 126.9872 },
  { id: 'food-tteokbokki', name: '남산 떡볶이', set: 'food', lat: 37.5609, lng: 126.9839 },
  { id: 'conv-golmok', name: '골목 편의점', set: 'convenience', lat: 37.5637, lng: 126.9858 },
  { id: 'sight-cathedral', name: '명동성당', set: 'sight', lat: 37.5633, lng: 126.9874 },
  { id: 'transit-myeongdong', name: '명동역', set: 'transit', lat: 37.5609, lng: 126.9863 },
]

export const isPartner = (shop: Shop): boolean => shop.perk !== undefined

/** 두 지점 사이 거리 (미터, 하버사인) */
export function distanceM(a: LatLng, b: LatLng): number {
  const r = 6371000
  const rad = (d: number) => (d * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * r * Math.asin(Math.sqrt(h))
}

/** 내 위치가 시연 지역에서 이만큼 안이면 지도를 내 위치에 맞춘다. 더 멀면 가게가 화면 밖이라 시연 지역을 보인다 */
export const NEAR_M = 3000

/** 지도 가운데. 위치를 모르거나 시연 지역에서 멀면 시연 지역 */
export function mapCenter(me: LatLng | null): LatLng {
  return me && distanceM(me, DEMO_CENTER) <= NEAR_M ? me : DEMO_CENTER
}
