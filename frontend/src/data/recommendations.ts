// P4 추천표. 원본은 레포 루트의 content/recommendations.json (ADR-006). 번들에 들어가므로 네트워크 없이 동작한다.
import type { TableRow } from '../core/recommend.ts'
import data from '../../../content/recommendations.json' with { type: 'json' }

export const RECOMMEND_TABLE: TableRow[] = data.rows
