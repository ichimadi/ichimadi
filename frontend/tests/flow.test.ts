// 화면 흐름: 한마디는 로그인 때 받은 목록(phrases)만 쓴다.
// P3 서울편: 한마디판(board)은 상황 고르기, 상황 한마디판(set) → 카드 → 상대방 → 도장. 도장첩은 상황마다 한 권, 책장(shelf)에서 고른다
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Phrase, Stamp } from '../src/core/types.ts'
import { isDeep, reduce, type State } from '../src/ui/flow.ts'

const phrase = (id: string, set?: string): Phrase => ({
  id,
  label: id,
  ko: '안녕하세요',
  kana: 'アンニョンハセヨ',
  ja: 'こんにちは',
  when: 'あいさつ',
  reply: '네',
  replyKana: 'ネ',
  replyJa: 'はい',
  ...(set ? { set } : {}),
})
const stamp = (phraseId: string): Stamp => ({ phraseId, at: '2026-11-29T05:00:00Z' })

function signedIn(phrases: Phrase[], stamps: Stamp[] = []): State {
  return reduce(null, {
    type: 'signedIn',
    accountId: 'j01',
    profile: { animal: 'tiger', koreanName: '양자' },
    stamps,
    phrases,
    first: 'board',
  })
}

/** set이 없는 한마디는 행사장(hackathon) 상황이다 */
const inSet = (phrases: Phrase[], stamps: Stamp[] = [], set = 'hackathon') => reduce(signedIn(phrases, stamps), { type: 'openSet', set })

test('상황 고르기 → 상황 한마디판 → 카드 → 도장. 받은 한마디 목록은 그대로', () => {
  const phrases = [phrase('cafe1', 'cafe'), phrase('cafe2', 'cafe')]
  let s = inSet(phrases, [], 'cafe')
  assert.deepEqual(s?.screen, { kind: 'set', set: 'cafe' })
  s = reduce(s, { type: 'openPouch', phrase: phrases[1], instant: true })
  assert.deepEqual(s?.screen, { kind: 'card', phrase: phrases[1] })
  s = reduce(s, { type: 'said' })
  s = reduce(s, { type: 'stamped', at: '2026-11-29T05:00:00Z' })
  assert.deepEqual(s?.screen, { kind: 'stamped', phrase: phrases[1] })
  assert.deepEqual(s?.stamps, [stamp('cafe2')])
  assert.deepEqual(s?.phrases, phrases)
})

test('한마디가 없는 상황은 열리지 않는다. 상황 고르기에서는 복주머니를 열 수 없다', () => {
  const phrases = [phrase('cafe1', 'cafe')]
  const board = signedIn(phrases)
  assert.equal(reduce(board, { type: 'openSet', set: 'food' }), board)
  assert.equal(reduce(board, { type: 'openPouch', phrase: phrases[0], instant: true }), board)
})

test('通じた 뒤: 위 버튼은 그 상황 한마디판, 아래 버튼은 그 상황 도장첩', () => {
  const phrases = [phrase('cafe1', 'cafe'), phrase('cvs1', 'convenience')]
  const stamped = reduce(
    reduce(reduce(inSet(phrases, [], 'convenience'), { type: 'openPouch', phrase: phrases[1], instant: true }), { type: 'said' }),
    { type: 'stamped', at: '2026-11-29T09:00:00Z' },
  )
  assert.deepEqual(reduce(stamped, { type: 'toSet' })?.screen, { kind: 'set', set: 'convenience' })
  assert.deepEqual(reduce(stamped, { type: 'toBook' })?.screen, { kind: 'book', set: 'convenience', closed: false })
})

test('책장에서 상황 도장첩을 고른다. 한마디가 없는 상황은 열리지 않는다', () => {
  const phrases = [phrase('cafe1', 'cafe')]
  const shelf = reduce(signedIn(phrases), { type: 'toShelf' })
  assert.deepEqual(shelf?.screen, { kind: 'shelf' })
  assert.deepEqual(reduce(shelf, { type: 'toBook', set: 'cafe' })?.screen, { kind: 'book', set: 'cafe', closed: false })
  assert.equal(reduce(shelf, { type: 'toBook', set: 'food' }), shelf)
  assert.deepEqual(reduce(shelf, { type: 'toBoard' })?.screen, { kind: 'board' })
})

test('도장첩 닫기는 그 상황의 한마디를 다 모았을 때만 된다', () => {
  const phrases = [phrase('cafe1', 'cafe'), phrase('cafe2', 'cafe'), phrase('cvs1', 'convenience')]
  const book = (stamps: Stamp[]) => reduce(reduce(signedIn(phrases, stamps), { type: 'toShelf' }), { type: 'toBook', set: 'cafe' })
  assert.deepEqual(reduce(book([stamp('cafe1')]), { type: 'closeBook' })?.screen, { kind: 'book', set: 'cafe', closed: false })
  // 다른 상황 도장은 세지 않는다
  assert.deepEqual(reduce(book([stamp('cafe1'), stamp('cvs1')]), { type: 'closeBook' })?.screen, { kind: 'book', set: 'cafe', closed: false })
  assert.deepEqual(reduce(book([stamp('cafe1'), stamp('cafe2')]), { type: 'closeBook' })?.screen, { kind: 'book', set: 'cafe', closed: true })
})

test('「알아들었어요」는 서버를 기다리지 않고 바로 찍는다. 이미 받은 한마디는 첫 시각 그대로', () => {
  const phrases = [phrase('q1')]
  const toPartner = (st: State) => reduce(reduce(reduce(st, { type: 'openPouch', phrase: phrases[0], instant: true }), { type: 'said' }), { type: 'stamped', at: '2026-11-29T09:00:00Z' })
  assert.deepEqual(toPartner(inSet(phrases))?.stamps, [{ phraseId: 'q1', at: '2026-11-29T09:00:00Z' }])
  assert.deepEqual(toPartner(inSet(phrases, [stamp('q1')]))?.stamps, [stamp('q1')])
})

test('서버 도장 목록은 어느 화면에서든 바꾼다. 다른 계정의 목록은 무시한다', () => {
  const phrases = [phrase('q1'), phrase('q2')]
  const onCard = reduce(inSet(phrases), { type: 'openPouch', phrase: phrases[0], instant: true })
  const synced = reduce(onCard, { type: 'stampsSynced', accountId: 'j01', stamps: [stamp('q2')] })
  assert.deepEqual(synced?.stamps, [stamp('q2')])
  assert.deepEqual(synced?.screen, onCard?.screen)
  assert.equal(reduce(onCard, { type: 'stampsSynced', accountId: 'other', stamps: [stamp('q2')] }), onCard)
})

test('서버가 받지 않은 도장(404)은 지우고 서버 문구를 남긴다. 다음 도장을 찍으면 문구는 사라진다', () => {
  const phrases = [phrase('q1'), phrase('q2')]
  const s = reduce(inSet(phrases, [stamp('q1'), stamp('q2')]), { type: 'stampDropped', accountId: 'j01', phraseId: 'q1', message: 'この一言は見つかりませんでした' })
  assert.deepEqual(s?.stamps, [stamp('q2')])
  assert.equal(s?.stampNotice, 'この一言は見つかりませんでした')
  const next = reduce(reduce(reduce(s, { type: 'openPouch', phrase: phrases[0], instant: true }), { type: 'said' }), { type: 'stamped', at: '2026-11-29T09:00:00Z' })
  assert.equal(next?.stampNotice, null)
  const other = signedIn(phrases, [stamp('q1')])
  assert.equal(reduce(other, { type: 'stampDropped', accountId: 'other', phraseId: 'q1', message: 'x' }), other)
})

test('한 번 열어 본 복주머니와 도장 받은 복주머니는 흔들림 없이 바로 카드', () => {
  const phrases = [phrase('q1'), phrase('q2'), phrase('q3')]
  let s = inSet(phrases, [stamp('q3')])
  s = reduce(s, { type: 'openPouch', phrase: phrases[0], instant: false })
  assert.deepEqual(s?.screen, { kind: 'opening', phrase: phrases[0] })
  s = reduce(reduce(s, { type: 'pouchOpened' }), { type: 'toSet' })
  assert.deepEqual(s?.screen, { kind: 'set', set: 'hackathon' })
  assert.deepEqual(reduce(s, { type: 'openPouch', phrase: phrases[0], instant: false })?.screen, { kind: 'card', phrase: phrases[0] })
  assert.deepEqual(reduce(s, { type: 'openPouch', phrase: phrases[1], instant: false })?.screen, { kind: 'opening', phrase: phrases[1] })
  assert.deepEqual(reduce(s, { type: 'openPouch', phrase: phrases[2], instant: false })?.screen, { kind: 'card', phrase: phrases[2] })
  // 다시 로그인(새로고침)하면 열어 본 기록은 없다
  assert.deepEqual(signedIn(phrases)?.opened, [])
})

test('뒤로 가기: 카드·도장→상황 한마디판, 상대방→카드, 도장첩→책장, 책장·상황 한마디판→상황 고르기. 상황 고르기·설정에서는 그대로', () => {
  const phrases = [phrase('cafe1', 'cafe')]
  const board = signedIn(phrases)
  const set = reduce(board, { type: 'openSet', set: 'cafe' })
  const card = reduce(set, { type: 'openPouch', phrase: phrases[0], instant: true })
  const partner = reduce(card, { type: 'said' })
  const stamped = reduce(partner, { type: 'stamped', at: '2026-11-29T09:00:00Z' })
  const shelf = reduce(board, { type: 'toShelf' })
  const book = reduce(shelf, { type: 'toBook', set: 'cafe' })
  const opening = reduce(set, { type: 'openPouch', phrase: phrases[0], instant: false })
  const back = (s: State) => reduce(s, { type: 'back' })?.screen
  assert.deepEqual(back(card), { kind: 'set', set: 'cafe' })
  assert.deepEqual(back(partner), { kind: 'card', phrase: phrases[0] })
  assert.deepEqual(back(stamped), { kind: 'set', set: 'cafe' })
  assert.deepEqual(back(opening), { kind: 'set', set: 'cafe' })
  assert.deepEqual(back(book), { kind: 'shelf' })
  assert.deepEqual(back(shelf), { kind: 'board' })
  assert.deepEqual(back(set), { kind: 'board' })
  assert.equal(reduce(board, { type: 'back' }), board)
  const setup = reduce(null, { type: 'signedIn', accountId: 'j01', profile: { animal: null, koreanName: null }, stamps: [], phrases, first: 'setup' })
  assert.equal(reduce(setup, { type: 'back' }), setup)
  assert.deepEqual(
    [board, setup, set, card, partner, stamped, shelf, book, opening].map((s) => isDeep(s!.screen)),
    [false, false, true, true, true, true, true, true, true],
  )
})

test('도장첩의 아직인 장에서 그 한마디 카드로 바로 간다', () => {
  const phrases = [phrase('cafe1', 'cafe'), phrase('cafe2', 'cafe')]
  const inBook = reduce(reduce(signedIn(phrases), { type: 'toShelf' }), { type: 'toBook', set: 'cafe' })
  assert.deepEqual(reduce(inBook, { type: 'openPouch', phrase: phrases[1], instant: true })?.screen, { kind: 'card', phrase: phrases[1] })
})

test('아래 탭 3개: マップ · 福袋(상황 고르기) · スタンプ帳(책장) 사이를 오간다. マップ의 가게를 누르면 그 상황 한마디판, 뒤로 가기는 상황 고르기', () => {
  const phrases = [phrase('cafe1', 'cafe')]
  const board = signedIn(phrases)
  const map = reduce(board, { type: 'toMap' })
  assert.deepEqual(map?.screen, { kind: 'map' })
  assert.deepEqual(reduce(map, { type: 'toBoard' })?.screen, { kind: 'board' })
  assert.deepEqual(reduce(map, { type: 'toShelf' })?.screen, { kind: 'shelf' })
  assert.deepEqual(reduce(map, { type: 'back' })?.screen, { kind: 'board' })
  assert.equal(isDeep(map!.screen), true)
  const shelf = reduce(board, { type: 'toShelf' })
  assert.deepEqual(reduce(shelf, { type: 'toMap' })?.screen, { kind: 'map' })
  const set = reduce(board, { type: 'openSet', set: 'cafe' })
  assert.deepEqual(reduce(set, { type: 'toMap' })?.screen, { kind: 'map' })
  // 탭이 없는 화면(카드 · 도장첩)에서는 マップ로 가지 않는다
  const card = reduce(set, { type: 'openPouch', phrase: phrases[0], instant: true })
  assert.equal(reduce(card, { type: 'toMap' }), card)
  const book = reduce(shelf, { type: 'toBook', set: 'cafe' })
  assert.equal(reduce(book, { type: 'toMap' }), book)
  // マップ의 가게를 누르면 그 상황 한마디판. 한마디가 없는 상황의 가게는 マップ에 머문다
  assert.deepEqual(reduce(map, { type: 'openSet', set: 'cafe' })?.screen, { kind: 'set', set: 'cafe' })
  assert.equal(reduce(map, { type: 'openSet', set: 'food' }), map)
  // マップ 가게 시트의 한마디는 상황 한마디판의 복주머니와 같은 길: 처음이면 여는 장면, 본 적 있으면 카드
  assert.deepEqual(reduce(map, { type: 'openPouch', phrase: phrases[0], instant: false })?.screen, { kind: 'opening', phrase: phrases[0] })
  const fromMap = reduce(map, { type: 'openPouch', phrase: phrases[0], instant: true })
  assert.deepEqual(fromMap?.screen, { kind: 'card', phrase: phrases[0] })
  assert.deepEqual(reduce(fromMap, { type: 'back' })?.screen, { kind: 'set', set: 'cafe' })
})

test('처음 도장·이름을 정하면 바로 레벨 진단(first). 이미 정한 사람은 진단 없이 상황 고르기', () => {
  const setup = reduce(null, {
    type: 'signedIn',
    accountId: 'j01',
    profile: { animal: null, koreanName: null },
    stamps: [],
    phrases: [phrase('cafe1', 'cafe')],
    first: 'setup',
  })
  const check = reduce(setup, { type: 'profileSaved', profile: { animal: 'tiger', koreanName: '양자' } })
  assert.deepEqual(check?.screen, { kind: 'check', first: true })
  assert.deepEqual(reduce(check, { type: 'toBoard' })?.screen, { kind: 'board' })
  assert.deepEqual(reduce(check, { type: 'back' })?.screen, { kind: 'board' })
  // 이미 정한 사람은 진단 없이 상황 고르기
  assert.deepEqual(signedIn([phrase('cafe1', 'cafe')])?.screen, { kind: 'board' })
})

test('マップ 가게 핀으로 들어온 상황 한마디판: 가게를 기억하고, 카드에서 돌아와도 유지, 뒤로 가기는 マップ', () => {
  const phrases = [phrase('cafe1', 'cafe')]
  const map = reduce(signedIn(phrases), { type: 'toMap' })
  const set = reduce(map, { type: 'openSet', set: 'cafe', shop: 'cafe-hanmogeum' })
  assert.deepEqual(set?.screen, { kind: 'set', set: 'cafe' })
  assert.equal(set?.shop, 'cafe-hanmogeum')
  const card = reduce(set, { type: 'openPouch', phrase: phrases[0], instant: true })
  const backToSet = reduce(card, { type: 'back' })
  assert.deepEqual(backToSet?.screen, { kind: 'set', set: 'cafe' })
  assert.equal(backToSet?.shop, 'cafe-hanmogeum')
  const backToMap = reduce(backToSet, { type: 'back' })
  assert.deepEqual(backToMap?.screen, { kind: 'map' })
  assert.equal(backToMap?.shop, undefined)
  // 福袋 탭(상황 고르기)에서 들어오면 가게가 없고 뒤로 가기는 상황 고르기
  const fromBoard = reduce(reduce(set, { type: 'toBoard' }), { type: 'openSet', set: 'cafe' })
  assert.equal(fromBoard?.shop, undefined)
  assert.deepEqual(reduce(fromBoard, { type: 'back' })?.screen, { kind: 'board' })
})
