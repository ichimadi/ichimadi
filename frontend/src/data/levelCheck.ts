// P4 레벨 진단의 「知ってる韓国語」 문항. 원본은 레포 루트의 content/level_check.json (가나·가짜 단어는 검수 전 초안)
import type { KnownWord, Tier } from '../core/recommend.ts'
import data from '../../../content/level_check.json' with { type: 'json' }

const TIERS: Tier[] = ['warmup', 'basic', 'talk', 'decoy']

export const KNOWN_WORDS: KnownWord[] = data.words.map((w) => {
  const tier = TIERS.find((t) => t === w.tier)
  if (!tier) throw new Error(`level_check.json: unknown tier ${w.tier}`)
  return { ko: w.ko, kana: w.kana, tier }
})
