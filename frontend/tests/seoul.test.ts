// P3 서울편: 상황 목록과 상황별 진행도
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Phrase, Stamp } from '../src/core/types.ts'
import { activeSets, phrasesOf, SEOUL_SETS, setProgress, shelfSets, visiblePhrases } from '../src/core/seoul.ts'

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

test('상황은 6개이고 코드가 겹치지 않는다', () => {
  assert.equal(SEOUL_SETS.length, 6)
  assert.equal(new Set(SEOUL_SETS.map((s) => s.code)).size, 6)
})

test('서울편 한마디가 있으면 그 상황만 정해진 순서로 보이고, 행사장은 보이지 않는다', () => {
  const phrases = [phrase('q1'), phrase('t1', 'transit'), phrase('c1', 'cafe'), phrase('x1', 'unknown')]
  assert.deepEqual(
    activeSets(phrases).map((s) => s.code),
    ['cafe', 'transit'],
  )
  assert.deepEqual(
    visiblePhrases(phrases).map((p) => p.id),
    ['c1', 't1'],
  )
})

test('서울편 한마디가 하나도 없으면 행사장을 상황 하나로 보인다 (콘텐츠가 들어가기 전)', () => {
  assert.deepEqual(
    activeSets([phrase('q1'), phrase('q2', 'hackathon')]).map((s) => s.code),
    ['hackathon'],
  )
  assert.deepEqual(activeSets([]), [])
})

test('상황별 진행도는 그 상황의 도장만 센다. 차오르는 비율은 받은 수 / 그 상황 한마디 수', () => {
  const phrases = [phrase('c1', 'cafe'), phrase('c2', 'cafe'), phrase('c3', 'cafe'), phrase('c4', 'cafe'), phrase('v1', 'convenience')]
  const p = setProgress([stamp('c1'), stamp('c2'), stamp('c3'), stamp('v1')], phrases, 'cafe')
  assert.deepEqual([p.count, p.total, p.complete, p.ratio], [3, 4, false, 0.75])
  assert.equal(setProgress([stamp('v1')], phrases, 'convenience').complete, true)
  assert.equal(setProgress([], phrases, 'food').ratio, 0)
  assert.deepEqual(
    phrasesOf(phrases, 'convenience').map((x) => x.id),
    ['v1'],
  )
})

test('책장에는 서울편 상황 뒤 맨 끝에 해커톤 책이 꽂힌다 (해커톤 한마디가 있을 때만, 두 번 꽂지 않는다)', () => {
  const both = [phrase('q1'), phrase('c1', 'cafe'), phrase('t1', 'transit')]
  assert.deepEqual(shelfSets(both).map((s) => s.code), ['cafe', 'transit', 'hackathon'])
  assert.deepEqual(shelfSets([phrase('c1', 'cafe')]).map((s) => s.code), ['cafe'])
  assert.deepEqual(shelfSets([phrase('q1')]).map((s) => s.code), ['hackathon'])
})
