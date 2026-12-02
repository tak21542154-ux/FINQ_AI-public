// 「보유 종목 가격 변동 알림」(텔레그램)이 **어느 계좌의 보유**로 낸 말인지 밝히는 순수 함수.
//
// ★왜 필요한가 — 실측(조각 ᵃ²′²¹ᵃ′, 2026-09-09)★ 이 알림의 근거는
// `useAppStore.positions` 다(`usePriceAlerts`). 그 값을 채우는 곳은 전 소스에서
// `useBridgePortfolio` 의 `setPositions` **한 곳**이고, 내용은 키움 브리지 `/balance`
// 응답이다. 브리지는 로그인한 키움 아이디의 계좌를 전부 읽어 두고도
// (`GetLoginInfo("ACCNO")` → `accounts`) 그 중 **한 계좌만** 골라 쓴다
// (`bridge_server.py:332~337` — `PREFERRED_ACCOUNT` 가 있으면 그것, 없으면 `accounts[0]`).
// 그리고 그 로그인은 **키움 모의투자 서버**일 수도 있다(`bridgeServerKind`).
//
// 그런데 이 알림 문구에는 그 근거가 **0건**이었다 — 「📉 삼성전자 10% 하락 · 손익
// -1,200,000원」이 모의투자 계좌 보유로도 똑같이 나갔고, 계좌를 둘 든 고객에게는 한
// 계좌 몫 손익이 그 종목의 손익 전부인 것처럼 나갔다(§178).
// ★화면보다 오래 남는다★ 잔고·조건검색 표는 다시 그리면 사라지지만 텔레그램 기록은
// 며칠 뒤에 다시 읽힌다 — 그래서 표(`bridgeAccountScopeNote`)를 고친 것만으로는 이
// 자리가 닫히지 않는다.
//
// ★모르면 아무 말도 하지 않는다(§178)★ 서버 종류를 모르거나(`null` — 이 값을 안 싣는
//   옛 브리지가 고객 PC 에 섞여 돈다) 계좌 목록·로그인 계좌번호를 모르면 종전 문구에서
//   **한 글자도 바뀌지 않는다.** 「하나뿐」과 「못 읽었다」는 다른 말이다.
// ★여기서는 「지금」이라 말해도 된다★ 다른 고지와 달리 이 자리에는 stale 갈래가 없다 —
//   알림을 내는 effect 는 `positions` 가 **새로 바뀐 회에만** 돌고, `setPositions` 는
//   `/balance` 가 `ok` 로 답한 회에만 불린다(`useBridgePortfolio:141`). 즉 알림이 나가는
//   순간의 브리지는 방금 답한 브리지다.
// ★어휘를 새로 짓지 않는다★ 주어는 표들이 쓰는 그 한 벌(`loginAccountWho`)을 그대로
//   받고, 계좌 셈도 `unscannedKiwoomAccounts` 를 그대로 쓴다 — 같은 사정을 두 자리가
//   다르게 부르면 어느 쪽이 맞는지 고객이 가릴 수 없다.
import type { BridgeServerKind } from './bridgeBalance'
import { loginAccountWho } from './bridgeAccountScopeNote'
import { unscannedKiwoomAccounts } from './holdingsScanScope'

export interface PriceAlertScope {
  /**
   * 알림 **제목**의 종목명 앞에 붙일 표식. 모르거나 실서버면 `''`(종전 그대로).
   * ★제목에 붙이는 이유★ 텔레그램 잠금화면·목록에는 제목만 뜬다 — 본문에만 적으면
   * 열어 보지 않는 고객에게는 없는 말과 같다.
   */
  titlePrefix: string
  /** 본문 끝에 덧붙일 근거 줄. 말할 근거가 없으면 빈 배열이다. */
  basisLines: string[]
}

// ★'가짜 돈' 이라고 부르지 않는다★ 모의투자 보유도 고객이 실제로 낸 주문의 결과다 —
// 알아야 할 것은 「이 손익으로 돈이 오가지 않았다」 하나다(`bridgeServerKindNote` 와 같은 규칙).
const MOCK_TAG = '[키움 모의투자] '
const MOCK_LINE =
  '이 손익은 키움 모의투자 서버에 로그인한 계좌의 것입니다 — 실제 돈이 들어간 보유가 아닙니다.'

/**
 * @param kind      `useAppStore.bridgeServerKind` — 브리지가 로그인해 있는 서버(모르면 `null`).
 * @param accounts  `useAppStore.bridgeAccounts` — 브리지 `/health` 의 계좌 목록(모르면 `null`).
 * @param accountNo `useAppStore.bridgeAccountNo` — 지금 로그인해 있는 계좌번호(모르면 `null`).
 */
export function priceAlertScope(
  kind: BridgeServerKind,
  accounts: string[] | null,
  accountNo: string | null,
): PriceAlertScope {
  const basisLines: string[] = []
  if (kind === 'mock') basisLines.push(MOCK_LINE)

  const others = unscannedKiwoomAccounts(accounts, accountNo)
  if (others > 0) {
    // ★「그 종목을 다 합치면 얼마다」라고 말하지 않는다★ 나머지 계좌 보유는 우리가
    //   읽은 적이 없다 — 아는 것은 「이 손익에 안 실렸다」뿐이다.
    basisLines.push(
      `${loginAccountWho(accountNo, false)} 하나의 보유로 낸 값입니다`
      + ` — 키움 계좌가 ${others + 1}개인데, 나머지 ${others}개 계좌에 같은 종목이 있어도`
      + ' 이 손익에는 실리지 않습니다.',
    )
  }

  return { titlePrefix: kind === 'mock' ? MOCK_TAG : '', basisLines }
}
