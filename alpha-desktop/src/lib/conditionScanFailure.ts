/*
  조건검색 결과칸이 «지금 무엇을 보여야 하는가» — 한 곳에서 정한다.

  ★왜 뽑아냈나(2026-09-07)★ PC 조건검색은 스캔이 실패하면 `toastError` 하나로만
  알렸다. 토스트는 몇 초 뒤 사라지는데 결과칸에는 **직전 스캔 결과가 그대로 서
  있었다**(`setResult(null)` 이 없다). 그래서 두 번째 스캔이 실패하면 고객은 첫
  스캔의 결과를 방금 누른 스캔의 결과로 읽었다 — 화면이 안 나온 결과를 나온 척한
  셈이다(§178). 그 우선순위를 JSX 조건식 네 개에 흩어 두면 다시 어긋나므로 순수
  함수로 못박는다. 폰(`app/condition-search.tsx`)은 진작 이렇게 하고 있었다.
*/

/** 결과칸에 그릴 것. `failed` 가 `items`·`no_match` 보다 **앞선다**. */
export type ScanPanelView = 'failed' | 'idle' | 'no_match' | 'items'

/**
 * 실패를 결과칸에 남기는 꼴.
 *
 * `retryable` 은 **[다시 시도] 를 눌러서 풀리는 실패인가**다. 눌러도 같은 자리에서
 * 같은 이유로 막히는 실패(예: 관심종목이 하나도 없다)에 버튼을 달면, 고객은
 * 무엇을 해야 풀리는지 대신 버튼을 되풀이해 누른다.
 */
export interface ScanFailure {
  text: string
  retryable: boolean
}

export interface ScanPanelState {
  /** 실패가 없으면 null. 새 스캔을 시작할 때 반드시 비운다. */
  fail: ScanFailure | null
  /** 마지막으로 받은 스캔 응답. 실패했을 때는 null 로 지운다(옛 결과 ≠ 이번 결과). */
  result: { items: unknown[] } | null
}

/**
 * 결과칸 상태 판정.
 *
 * ★실패가 결과보다 앞선다★ 옛 결과가 남아 있어도 이번 스캔이 실패했으면 결과칸은
 * 실패를 말한다. 스캔 중(`scanning`)은 여기서 가리지 않는다 — 이 화면은 다시
 * 훑는 동안 직전 표를 남겨 두는 쪽을 택했고(그 표는 '직전' 이라는 사실이 요약줄에
 * 적혀 있다) 그 판단은 이번에 뒤집지 않았다.
 */
export function scanPanelView(s: ScanPanelState): ScanPanelView {
  if (s.fail && s.fail.text.trim()) return 'failed'
  if (!s.result) return 'idle'
  return s.result.items.length > 0 ? 'items' : 'no_match'
}
