/**
 * factInterpBlocks — 서버가 문장 앞에 붙여 보내는 `[사실]` / `[해석]` 라벨을
 * 화면에서 **블록으로 갈라** 보여주기 위한 순수 파서.
 *
 * 왜 필요한가(실측):
 * 백엔드 `ai_insights.py:410` 은 `summary = _fact(facts) + "\n" + _interp(judgment)` 로
 * 사실 블록과 해석 블록을 개행으로 이어 보낸다. 제안(`suggestions`)은
 * `_fact_then_interp()` 라 **한 줄 안에 두 라벨**이 들어온다.
 * 그런데 화면은 그 문자열을 `<p>` 하나에 그대로 넣었다 — HTML 은 개행을 공백으로
 * 접으므로 고객에게는 두 블록이 **한 덩어리**로 보였고, `[사실]`·`[해석]` 은
 * 본문과 같은 크기·같은 색의 글자라 어디서 갈리는지 읽히지 않았다.
 *
 * ★서버 문자열 규약을 화면 로직이 파싱하게 만들되, 실패는 원문으로 되돌아간다★
 * 라벨이 하나도 없으면 `kind: 'plain'` 블록 하나로 원문을 그대로 돌려준다.
 * 라벨 앞에 붙은 글자도 버리지 않고 `plain` 으로 낸다 — 파싱이 어긋나도
 * 고객이 보던 글자가 사라지는 일은 없어야 한다(§178: 있는 것을 없다고 하지 않는다).
 */

export type FactInterpKind = 'fact' | 'interp' | 'plain'

export interface FactInterpBlock {
  kind: FactInterpKind
  text: string
}

export const FACT_LABEL = '[사실]'
export const INTERP_LABEL = '[해석]'

/** 라벨의 화면 표기(배지 글자). 서버 문자열의 대괄호는 배지가 대신한다. */
export const KIND_BADGE: Record<FactInterpKind, string> = {
  fact: '사실',
  interp: '해석',
  plain: '',
}

const LABEL_RE = /\[(사실|해석)\]/g

/**
 * `[사실] a\n[해석] b` · `[사실] a [해석] b` 를 블록 배열로 가른다.
 *
 * - 라벨이 없으면 `[{ kind: 'plain', text: 원문 }]` (기존 화면과 동일).
 * - 빈 문자열/공백만이면 `[]` — 없는 자리에 빈 블록을 그리지 않는다.
 */
export function splitFactInterp(raw: string | null | undefined): FactInterpBlock[] {
  const src = (raw ?? '').trim()
  if (!src) return []

  const blocks: FactInterpBlock[] = []
  let cursor = 0
  let pending: FactInterpKind | null = null

  const push = (kind: FactInterpKind, text: string) => {
    const t = text.trim()
    if (t) blocks.push({ kind, text: t })
  }

  LABEL_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = LABEL_RE.exec(src)) !== null) {
    const chunk = src.slice(cursor, m.index)
    push(pending ?? 'plain', chunk)
    pending = m[1] === '사실' ? 'fact' : 'interp'
    cursor = m.index + m[0].length
  }
  push(pending ?? 'plain', src.slice(cursor))

  return blocks.length > 0 ? blocks : [{ kind: 'plain', text: src }]
}

/** 라벨이 하나라도 있었는지 — 화면이 배지를 켤지 판단할 때 쓴다. */
export function hasFactInterpLabel(raw: string | null | undefined): boolean {
  const src = raw ?? ''
  return src.includes(FACT_LABEL) || src.includes(INTERP_LABEL)
}
