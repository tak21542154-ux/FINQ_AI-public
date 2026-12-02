// 브리지가 밝힌 **서버 종류**(모의투자/실서버)를 화면 문구로 옮기는 순수 함수.
//
// ★왜 필요한가 — 실측(2026-09-07 조각 ⓐ-3ᵖ³⁸ᵈ)★ PC 「체결」 표가 그리는 것은
// `/api/account/executed` 가 아니라 **키움 브리지 국내주식 장부 한 벌**이다
// (`useBridgePortfolio` `/executions` + `useBridgeWS` 실시간 체잔 — 데스크톱 전체에서
// `/api/account/executed` 호출은 0건이다). 그 표의 **범위** 고지는 이미 있었지만
// (`ORDER_LIST_SCOPE_NOTE` — 국내주식만 본다), 그 국내주식 장부가 **모의투자
// 로그인으로 낸 것인지 실계좌로 낸 것인지**는 어디에도 없었다.
//
// 키움 브리지는 한 번에 **한 계좌에만** 로그인한다. 그래서 이 표에 뜬 체결은 전부
// 지금 로그인해 있는 그 서버의 것이다 — 그 사실을 한 줄로 말한다.
//
// ★모르면 아무 말도 하지 않는다(§178)★ `null` 이면 종전 화면과 **한 글자도 다르지
// 않다.** `null` 이 되는 경우가 둘이고 둘 다 실제로 있다:
//   ① 이 값을 안 싣는 옛 브리지(고객 PC 의 exe 는 자동 업데이트가 없다).
//   ② 브리지는 실었는데 키움이 준 원문이 빈 문자열이었다 — `dynamicCall` 실패도 같은
//      값이라 「실서버다」와 「못 읽었다」가 구분되지 않는다(`server_kind.py`).
// 어느 쪽이든 '실계좌다' 라고 적으면 모의투자 체결을 실거래로 읽게 만든다.
//
// ★조각 ⓐ-3ᵖ³⁸ᵈ³ (2026-09-07)★ 처음엔 「체결」 표에만 붙였는데, **같은 브리지 장부를
// 보는 표가 둘 더 있다** — 「잔고」(`positions`)와 「미체결」(`orders` 중 대기분). 셋 다
// `useBridgePortfolio`/`useBridgeWS` 가 그 `/balance`·`/executions` 응답에서 채운다
// (`setPositions` 호출부 1곳·`setOrders` 2곳, 전부 브리지). 그래서 세 표 모두 같은 로그인의
// 것이고, 고지도 셋에 똑같이 해당한다. 다만 **문구는 표마다 다르다** — 잔고 밑에
// 「이 체결은…」이 붙으면 무슨 말인지 모른다.
import type { BridgeServerKind } from './bridgeBalance'
import type { BalanceUnloadedReason } from './balanceSummaryState'

export interface BridgeServerKindNote {
  /** 표 밑에 붙일 한 줄. */
  text: string
  /** 실계좌면 `true` — 화면이 색을 달리 줄 근거(돈이 실제로 나간 체결이다). */
  live: boolean
  /**
   * 이 서버 종류가 **지금 것이 아니라 마지막으로 본 것**이면 `true`
   * (조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹). 화면이 표식을 달리 줄 근거다.
   */
  stale: boolean
}

/**
 * 어느 표에 붙이는 고지인가. 같은 서버라도 표마다 **고객이 오해하는 것이 다르다** —
 * 체결은 「이미 오간 돈」, 미체결은 「곧 오갈 돈」, 잔고는 「지금 가진 돈」이다.
 * 한 문구를 세 표에 돌려 쓰면 잔고 밑에 「이 체결은…」이 붙어 무슨 말인지 모르게 된다.
 */
export type BridgeServerKindTable = 'filled' | 'pending' | 'balance'

// ★'가짜 돈' 이라고 부르지 않는다★ 모의투자 체결도 전략이 실제로 낸 주문이다 —
// 고객이 알아야 할 것은 '이 체결로 돈이 오가지 않았다' 는 사실 하나다.
const MOCK_PREFIX = '지금 브리지는 키움 모의투자 서버에 로그인해 있습니다'
const REAL_PREFIX = '지금 브리지는 키움 실서버에 로그인해 있습니다'

// ★브리지가 답을 끊으면 이 값은 «지금» 이 아니다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹, 2026-09-07)★
// `useBridgePortfolio` 는 `/balance` 가 `ok` 일 때만 `setBridgeServerKind` 를 부른다.
// 브리지 프로세스가 내려가거나(`bridge_down`) 키움 로그인이 풀리면(`not_connected`)
// 스토어에는 **마지막으로 본 값**이 그대로 남는다. 그런데 위 문구는 「지금 … 로그인해
// 있습니다」라고 현재를 단언한다 — 바로 윗줄의 기준시각은 「12분 전」이라고 말하는데
// 아랫줄이 「지금」이라 하면, 고객은 연결이 살아 있고 값만 늦는 줄로 읽는다(§178).
// ★특히 `not_connected` 가 위험하다★ 키움에서 로그아웃한 고객이 **다른 서버**(모의↔실)로
// 다시 로그인할 수 있다. 그 사이 이 줄은 옛 서버를 지금 서버라고 부른다.
const MOCK_PREFIX_STALE =
  '마지막으로 확인했을 때 브리지는 키움 모의투자 서버에 로그인해 있었습니다'
const REAL_PREFIX_STALE =
  '마지막으로 확인했을 때 브리지는 키움 실서버에 로그인해 있었습니다'
// 뒤에 한 번 더 붙는다 — 「지금은 모른다」를 말하지 않으면 과거형만으로는 안 읽힌다.
const STALE_TAIL = '지금은 브리지에 닿지 못해 서버가 바뀌었는지 알 수 없습니다.'

/**
 * 그 서버 종류가 **지금 것인지** — 같은 폴링 회의 잔고 사정으로 가른다.
 *
 * `bridge_down`(요청 자체 실패)·`not_connected`(브리지는 살아 있고 키움 로그인이 없음)
 * 둘만 「못 본다」다. `no_data`·`deposit_missing` 은 브리지가 `ok` 로 답한 회라
 * 서버 종류도 그 응답에서 방금 갱신됐고, `null` 은 사정이 없는 정상 회다.
 *
 * ★체결·미체결 표(`/executions`)에도 이 값을 쓴다★ 그 둘은 사정을 따로 안 들고 있는데,
 * `bridge_down` 은 브리지 프로세스 자체에 못 닿았다는 뜻이고 `not_connected` 는 키움
 * 로그인 사실이라 **같은 브리지의 모든 장부에 그대로 해당한다.**
 */
export function bridgeLinkLost(reason: BalanceUnloadedReason | null | undefined): boolean {
  return reason === 'bridge_down' || reason === 'not_connected'
}

const TAIL: Record<BridgeServerKindTable, { mock: string; real: string }> = {
  filled: {
    mock: '이 체결은 실제 매매가 아닙니다.',
    real: '이 체결은 실제 매매입니다.',
  },
  pending: {
    // ★미체결은 «아직 되돌릴 수 있는» 주문이다★ 실서버라면 체결되는 순간 돈이 오간다 —
    // 취소·정정 버튼이 바로 옆에 있는 표라 어느 서버인지가 체결 표보다 더 급하다.
    mock: '여기 뜬 주문은 실제 매매가 아닙니다 — 체결돼도 돈이 오가지 않습니다.',
    real: '여기 뜬 주문은 실제 매매입니다 — 체결되면 실제로 돈이 오갑니다.',
  },
  balance: {
    // ★잔고는 «지금 가진 돈»이다★ 모의투자 평가금액을 실제 자산으로 읽으면 고객이
    // 자기 재산을 잘못 안다. 반대로 실계좌를 모의로 읽으면 아무 대비 없이 손실을 둔다.
    mock: '이 잔고와 손익은 모의투자 계좌의 것입니다 — 실제 자산이 아닙니다.',
    real: '이 잔고와 손익은 실계좌의 것입니다 — 실제 자산입니다.',
  },
}

/**
 * 「체결」·「미체결」·「잔고」 표 밑에 붙일 서버 고지. 모르면 `null`(= 아무것도 그리지 않는다).
 *
 * `table` 을 생략하면 「체결」 문구다 — 이 함수가 처음 붙은 자리라 기존 호출부를 그대로 둔다.
 * `reason` 을 생략하면 **종전과 한 글자도 다르지 않다**(현재형).
 *
 * ★표에 뜬 값 자체는 그대로 그 서버의 것이다★ 브리지가 끊겨도 화면에 남아 있는 잔고·체결·
 * 미체결은 마지막으로 받은 그 로그인의 장부다 — 그래서 뒤 토막(표별 문구)은 **안 바꾼다.**
 * 바뀌는 것은 「지금 …이다」라는 현재 단언뿐이다.
 */
export function bridgeServerKindNote(
  kind: BridgeServerKind,
  table: BridgeServerKindTable = 'filled',
  reason: BalanceUnloadedReason | null = null,
): BridgeServerKindNote | null {
  if (kind !== 'mock' && kind !== 'real') return null
  const stale = bridgeLinkLost(reason)
  const prefix = stale
    ? (kind === 'mock' ? MOCK_PREFIX_STALE : REAL_PREFIX_STALE)
    : (kind === 'mock' ? MOCK_PREFIX : REAL_PREFIX)
  const text = stale
    ? `${prefix} — ${TAIL[table][kind]} ${STALE_TAIL}`
    : `${prefix} — ${TAIL[table][kind]}`
  return { text, live: kind === 'real', stale }
}
