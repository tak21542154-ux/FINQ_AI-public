/**
 * 「내 기록」 [더 보기] 의 **다음 `offset` 을 무엇으로 세는가** — 접속 기록·매매 로그 공통 한 벌.
 *
 * ★왜 이 파일이 생겼나(2026-09-14 실측, 수정 전 `app/access-logs.tsx:140`·`app/trade-logs.tsx:143`)★
 * 두 화면 모두 [더 보기] 가 `items.length` 를 다음 `offset` 으로 보냈다 — **화면에 그려진
 * 줄 수**다. 그런데 이 목록은 겹친 줄을 거른다(`appendAccessLogs`·`appendTradeLogs` —
 * 읽는 도중 새 줄이 머리에 붙으면 다음 쪽이 앞 쪽의 끝줄을 다시 준다). 거르고 나면 손에
 * 든 줄 수는 **서버가 실제로 내려준 줄 수보다 작다.** 그 작은 수를 다음 `offset` 으로
 * 보내니 이미 받은 구간을 한 번 더 받아 왔다.
 *
 * ★그 어긋남은 «쌓인다»★ 쪽을 넘길 때마다 머리에 K 줄이 붙는다고 하면(=거르는 줄 수),
 * 다음 요청이 겹쳐 받는 줄은
 *   종전(`items.length`): K → 2K → 3K → …  (쪽을 넘길수록 커진다)
 *   지금(`served`)      : K → K  → K  → …  (그 쪽에서 새로 붙은 만큼만)
 * 이다. 종전에는 (n-1)K 가 한 쪽(100줄)을 넘는 순간 **받은 줄이 전부 겹친 줄**이 되어
 * 목록이 한 줄도 안 늘었다.
 *
 * ★PC 와 «망가지는 꼴»이 다르다★ PC 는 그때 [더 보기] 가 사라졌다(접는 규칙이 있다).
 * 폰의 「여기가 끝인가」 판정(`accessLogMoreView`·`tradeLogMoreView`)은 서버가 준 줄 수
 * (`lastPageCount`)로만 가르므로 **버튼이 안 사라진다** — 100줄을 꼬박 받았으니 끝이
 * 아니라고 읽는다. 그래서 고객에게는 **눌러도 아무 일도 안 나는 버튼**이 남는다.
 * 누를 때마다 모바일 데이터로 100줄을 받아 전부 버린다.
 *
 * ★고친 방법은 한 줄이다★ 다음 `offset` 은 「서버가 우리에게 준 줄의 끝자리」
 * = `보낸 offset + 이번에 받은 줄 수` 다.
 *
 * ★당겨서 새로고침·필터 바꾸기는 여기서 손대지 않는다★ 그 자리는 1페이지부터 다시
 * 받으면서 앞에 새 줄을 끼우는 일이라 셈이 다르다(`refreshAccessLogs`·`refreshTradeLogs`).
 * 두 화면 모두 그 뒤에는 `served` 를 **종전과 똑같이** 손에 든 줄 수로 되돌린다 —
 * 이 조각이 없애려는 것은 [더 보기] 를 이어 누를 때 «쌓이는» 어긋남이고, 새로고침은
 * 그 쌓임을 끊는 자리다.
 */

export interface LogsPageInput<T> {
  /** 손에 들고 있던 줄(이번 쪽을 받기 «전») */
  prev: T[];
  /** 이번 요청이 **보낸** `offset` */
  offset: number;
  /** 이번 요청이 **받은** 줄(서버가 준 그대로 — 거르기 전) */
  incoming: T[];
  /** 겹친 줄을 거르며 잇는 한 벌(`appendAccessLogs`·`appendTradeLogs`) */
  merge: (prev: T[], incoming: T[]) => T[];
}

export interface LogsPageResult<T> {
  /** 화면에 그릴 줄 */
  items: T[];
  /** ★다음 [더 보기] 가 보낼 `offset`★ = 서버가 우리에게 준 줄의 끝자리 */
  served: number;
  /** 「여기가 끝인가」 판정이 읽는 값 — **서버가 준 줄 수**(거르기 전). 종전 그대로다. */
  lastPageCount: number;
}

export function applyLogsPage<T>(input: LogsPageInput<T>): LogsPageResult<T> {
  const { prev, offset, incoming, merge } = input;
  return {
    items: merge(prev, incoming),
    served: offset + incoming.length,
    lastPageCount: incoming.length,
  };
}
