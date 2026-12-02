/**
 * 투자분석 탭 등락상위 리스트의 '값이 없다' 갈래.
 *
 * 왜 필요한가(2026-08-28 실측, `InvestmentDashboard.tsx` 수정 전 소스):
 * 폴링 로직은 두 상황을 **이미 구분해서** 들고 있었다 —
 *   · `fetchMarketMovers()` 가 `null`  → 백엔드에 못 닿았다(3회 재시도 후에도).
 *   · 응답은 왔는데 `items.length === 0` → 거래소가 실제로 0건을 줬다.
 * 그런데 둘 다 `moversState = 'empty'` 한 값으로 접혀 화면 문구가 하나뿐이었다:
 *   「등락 데이터가 없습니다. / 백엔드 미연결이거나 장 시간이 아닐 수 있습니다.」
 * 즉 **코드가 애써 구분한 것을 화면 직전에 버렸다.** 고객은 자기가 무엇을
 * 해야 하는지(백엔드 연결을 볼 것인가, 그냥 기다릴 것인가) 알 수 없었고,
 * 응답이 정상으로 온 경우까지 '미연결일 수 있다' 고 말해 없는 장애를 암시했다.
 *
 * ★`unreachable` 은 추측이 아니다★ 화면은 `null` 을 세 번 재시도한 뒤에만 이 갈래에
 * 들어온다. 그 전까지는 `loading` 이라 이 함수를 부르지 않는다.
 *
 * ★2026-09-04 조각 ㋿¹⁷⁰′ — 남아 있던 절반★ 위 구분은 옳았지만 `unreachable` 갈래의
 * 둘째 줄이 **사유와 무관하게 늘 같은 말**이었다: 「백엔드에 연결하지 못했습니다.」
 * 이 라우트는 로그인이 필요한데(`app/api/routes/market_dashboard.py:445` 의
 * `Depends(get_current_user)`), refresh 까지 실패한 401 갈래는 **연결은 됐고 세션이
 * 끝난 것**이라 그 말이 거짓이다 — 고객은 자기 네트워크만 들여다보고, 기다려도 안
 * 풀린다(§178). 500·404·타임아웃도 같은 한 마디로 뭉개졌다. 그래서 사유를 받는다.
 * ★`no_items` 갈래는 한 글자도 안 바꾼다★ 그건 백엔드가 정상 응답으로 0건을 준
 * 것이고(예: Render IP 업비트 차단) 실패가 아니라 **사유가 없는 게 맞다.**
 */
import type { InfoFailNote } from './infoFailNote'

export type MoversEmpty =
  /** 백엔드 응답 자체를 못 받았다 */
  | { kind: 'unreachable'; note: string; hint: string }
  /** 응답은 받았고 종목이 0건이었다 */
  | { kind: 'no_items'; note: string; hint: string }

/**
 * 응답을 받았는지(`hasResponse`)로 갈린다 — 받았으면 미연결이라고 말하지 않는다.
 *
 * `fail` 은 **못 받은 갈래에서만** 쓰인다(있으면). 사유를 못 얻었으면 종전 문구
 * 그대로다 — 모르는 것을 아는 척하지 않는다. 문장은 정보·테마·차트·시장개요
 * 패널이 쓰는 `infoFailNote` 한 벌 그대로고, 여기서 새로 짓지 않는다
 * (같은 원인에 같은 말 — 패널마다 다른 말을 하지 않는다).
 */
export function moversEmptyView(hasResponse: boolean, fail?: InfoFailNote | null): MoversEmpty {
  if (!hasResponse) {
    if (fail) {
      return {
        kind: 'unreachable',
        note: `${fail.head}.`,
        hint: fail.detail,
      }
    }
    return {
      kind: 'unreachable',
      note: '등락 데이터를 불러오지 못했습니다.',
      // 위 시장개요 스트립의 미연결 문구와 같은 어휘를 쓴다 — 한 화면에서 두 말을 하지 않는다.
      hint: '서버에 연결하지 못했습니다. 연결을 확인해주세요.',
    }
  }
  return {
    kind: 'no_items',
    note: '등락 상위 종목이 없습니다.',
    // 응답은 정상이다. 연결을 의심하게 만들지 않고, 왜 비어 있을 수 있는지만 말한다.
    hint: '거래소가 지금은 종목을 주지 않았습니다 — 장 시간이 아닐 수 있습니다.',
  }
}
