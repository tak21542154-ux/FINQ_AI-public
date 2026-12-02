/**
 * 프리셋 복제본 이름 짓기.
 *
 * ★왜 있나★ 예전에는 `${p.name} (복제)` 한 줄이었다. 같은 프리셋을 두 번 복제하면
 * 「거래량 급증 모멘텀 (복제)」 두 장이 **글자 하나 안 틀리고 같은 이름**으로 목록에
 * 나란히 놓였다. 규칙 요약 줄도 원본이 같으니 같은 문장이라 **두 카드를 구분할 단서가
 * 하나도 없었고**, 그 상태로 [▶ 실행] 을 눌렀다 — 어느 쪽을 돌렸는지 모른 채로.
 * (편집해서 규칙을 바꾼 쪽과 원본 그대로인 쪽을 섞으면 결과가 달라진다.)
 *
 * 서버 제약: `user_conditions.name` 은 `String(100)` 이고 라우트도 `max_length=100`
 * 이다(`condition_models.py:37` · `condition_search.py:42`). 넘기면 422 로 튕겨
 * 고객에게는 "복제 실패" 만 보인다 — 그래서 여기서 100 자 안에 넣는다.
 */
export const CONDITION_NAME_MAX = 100

/** 이미 쓰는 이름과 겹치지 않는 복제본 이름. 겹치면 `(복제 2)`, `(복제 3)` … 로 올린다. */
export function cloneConditionName(base: string, existing: readonly string[]): string {
  const used = new Set(existing.map((n) => n.trim()))
  const root = base.trim()

  // 후보를 100자 안에 넣는다. 꼬리표는 절대 자르지 않는다 — 잘린 꼬리표는 이름을 거짓말로 만든다.
  const fit = (suffix: string): string => {
    const room = CONDITION_NAME_MAX - suffix.length
    // 꼬리표만으로 100 자를 넘는 일은 없지만(최대 12자), 넘으면 꼬리표만 남긴다.
    if (room <= 0) return suffix.trim()
    return `${root.slice(0, room).trimEnd()}${suffix}`
  }

  const first = fit(' (복제)')
  if (!used.has(first)) return first

  // 무한루프를 만들지 않는다 — 겹칠 수 있는 것은 이미 있는 개수만큼이다.
  for (let n = 2; n <= used.size + 2; n += 1) {
    const candidate = fit(` (복제 ${n})`)
    if (!used.has(candidate)) return candidate
  }
  return first
}
