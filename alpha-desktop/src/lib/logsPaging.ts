/**
 * 「내 기록」 [더 보기] 의 **다음 `offset` 을 무엇으로 세는가** — 접속 기록·매매 로그 공통 한 벌.
 *
 * ★왜 이 파일이 생겼나(2026-09-14 실측, 수정 전 `MyLogsPanel.tsx:221`·`:371`)★
 * 두 탭 모두 [더 보기] 가 `load(st.items.length)` 였다 — **화면에 그려진 줄 수**를
 * 다음 `offset` 으로 보냈다. 그런데 이 표는 겹친 줄을 거른다
 * (`appendAccessLogs`·`appendTradeLogs` — 읽는 도중 새 줄이 머리에 붙으면 다음 쪽이
 * 앞 쪽의 끝줄을 다시 준다). 거르고 나면 손에 든 줄 수는 **서버가 실제로 내려준 줄 수보다
 * 작다.** 그 작은 수를 다음 `offset` 으로 보내니 이미 받은 구간을 한 번 더 받아 왔다.
 *
 * ★그 어긋남은 «쌓인다»★ 쪽을 넘길 때마다 머리에 K 줄이 붙는다고 하면(=거르는 줄 수),
 * 다음 요청이 겹쳐 받는 줄은
 *   종전(`items.length`): K → 2K → 3K → …  (쪽을 넘길수록 커진다)
 *   지금(`served`)      : K → K  → K  → …  (그 쪽에서 새로 붙은 만큼만)
 * 이다. 종전에는 (n-1)K 가 한 쪽(50줄)을 넘는 순간 **받은 줄이 전부 겹친 줄**이 되어
 * 「한 줄도 안 늘었으면 접는다」 규칙에 걸렸다 — 아직 볼 기록이 남았는데 [더 보기] 가
 * 사라졌다. 체결이 몰린 시간에 K 가 3 이면 열일곱 번째 쪽쯤이다.
 *
 * ★고친 방법은 한 줄이다★ 다음 `offset` 은 「서버가 우리에게 준 줄의 끝자리」
 * = `보낸 offset + 이번에 받은 줄 수` 다. 첫 쪽(`offset === 0`)이면 그대로 이번에 받은
 * 줄 수라, 기간·구분·검색을 바꿔 `load(0)` 이 다시 돌 때 **되돌리는 자리가 따로 없다.**
 *
 * ★「더 있나」 판정은 여기서 새로 짓지 않는다★ 종전에 화면이 쓰던 세 조건을 그대로
 * 옮겨 온 것뿐이다(`items.length < total` · 받은 줄 > 0 · 거른 뒤 한 줄이라도 늘었나).
 * 마지막 조건은 이제 「제자리를 다시 묻는다」는 뜻이 아니라, **`offset` 을 무시하는
 * 서버**를 만났을 때 아무 일도 안 하는 버튼을 남기지 않으려는 안전장치다.
 */

export interface LogsPageInput<T> {
  /** 손에 들고 있던 줄(이번 쪽을 받기 «전») */
  prev: T[]
  /** 이번 요청이 **보낸** `offset` */
  offset: number
  /** 이번 요청이 **받은** 줄(서버가 준 그대로 — 거르기 전) */
  incoming: T[]
  /** 서버가 준 기간 내 전체 건수 */
  total: number
  /** 겹친 줄을 거르며 잇는 한 벌(`appendAccessLogs`·`appendTradeLogs`) */
  merge: (prev: T[], incoming: T[]) => T[]
}

export interface LogsPageResult<T> {
  /** 화면에 그릴 줄 */
  items: T[]
  /** ★다음 [더 보기] 가 보낼 `offset`★ = 서버가 우리에게 준 줄의 끝자리 */
  served: number
  /** [더 보기] 를 그릴 것인가 */
  hasMore: boolean
}

export function applyLogsPage<T>(input: LogsPageInput<T>): LogsPageResult<T> {
  const { prev, offset, incoming, total, merge } = input
  const first = offset === 0
  // 첫 쪽은 이어 붙이지 않는다 — 필터가 바뀌어 다시 받은 것이라 앞의 줄은 버린다.
  const items = first ? incoming : merge(prev, incoming)
  return {
    items,
    served: offset + incoming.length,
    hasMore: items.length < total && incoming.length > 0 && (first || items.length > prev.length),
  }
}
