// 빠른실행(동시매입·잔고일괄매도)이 **못 했을 때 무엇을 하면 되는지** — 화면과 분리한 순수 함수.
//
// ★왜 필요한가★ `QuickActions.tsx` 는 두 자리에서 원인이 다른 실패를 한 문장으로 묶었다.
//
//  ① 잔고일괄매도 — `const list = bal?.positions || positions` 로 목록을 잡고
//     비어 있으면 **"보유종목 없음"** 이라고 단언했다. 그런데 `positions` 의 초기값은
//     `[]` 이고(`useAppStore.ts:134`), 키움 브리지가 한 번도 응답하지 않아도 `[]` 다
//     (`useBridgePortfolio.ts:48` 이 실패를 `catch {}` 로 삼킨다). 게다가 브리지는
//     보유목록을 `holdings`(snake_case)로 주므로 `bal?.positions` 는 사실상 늘
//     undefined 다(`bridgeBalance.ts` 가 그래서 생겼다) — 즉 판정은 **스토어 값
//     하나뿐**이다. 브리지가 꺼진 고객이 손절하려고 [잔고일괄매도]를 눌렀는데
//     "보유종목 없음" 이 떴다. 포지션은 그대로 살아 있는데 **계좌가 비었다고 말한
//     것**이다(§178). 잔고 탭은 `balanceSummaryState` 로 이미 갈라 놨는데
//     (`a3fbb53f`) 정작 **파는 버튼**은 안 갈려 있었다.
//
//  ② 동시매입 — `deposit <= 0 || price <= 0` 을 묶어 "예수금 / 가격 정보 부족 —
//     bridge 미연결 가능" 하나로 냈다. 브리지가 안 붙은 것인지, 붙었는데 예수금이
//     정말 0원인지, 시세가 아직 안 온 것인지 고객이 구분할 수 없었다. "가능" 이라는
//     추측만 남아 무엇을 확인해야 하는지 알 수 없다.
//
// ★막는 쪽으로 넘기지 않는다★ 두 함수 모두 **팔 것/살 것이 실제로 있으면 그대로
// 통과**시킨다. 판정이 바뀌는 것은 원래도 막히던 자리의 **문장뿐**이고, 주문 전송
// 경로(`orderBuy`/`orderSell`)는 한 줄도 지나지 않는다.
import { BALANCE_UNLOADED_NOTE } from './balanceSummaryState'

/** 브리지가 지금 응답하지 않을 때. '아직 못 읽었다' 와 원인이 달라 문장을 나눈다. */
export const BRIDGE_DOWN_NOTE =
  '잔고를 읽지 못했습니다 — 키움 브리지 연결을 확인해주세요. 보유 종목이 없다는 뜻이 아닙니다.'

const NOTE_NO_POSITIONS = '연동된 계좌에 보유 종목이 없습니다.'
const NOTE_NO_DEPOSIT = '연동된 계좌의 예수금이 0원입니다. 입금 후 다시 시도해 주세요.'
const NOTE_NO_PRICE = '현재가를 아직 받지 못했습니다 — 시세 연결을 확인해주세요.'

/** 통과(`null`) 아니면 **무엇을 하면 되는지** 한 줄. */
export type QuickActionNotice = string | null

/**
 * 잔고일괄매도를 못 하는 이유.
 * @param bridgeOk   이번 `/balance` 호출이 `ok` 로 돌아왔는가(미응답·에러면 false)
 * @param positionsLoaded 스토어가 잔고를 한 번이라도 받았는가(`setPositions` 호출됨)
 * @param count      실제로 팔 목록의 길이
 */
export function sellAllNotice(args: {
  bridgeOk: boolean
  positionsLoaded: boolean
  count: number
}): QuickActionNotice {
  const { bridgeOk, positionsLoaded, count } = args
  // ★플래그보다 데이터가 우선★ 팔 것이 있으면 어떤 플래그로도 막지 않는다.
  if (count > 0) return null
  // 지금 브리지가 안 붙었으면 목록을 확인할 수도, 팔 수도 없다 — 예전에 읽은 적이
  // 있든 없든 '없다' 고 단언하면 안 된다.
  if (!bridgeOk) return BRIDGE_DOWN_NOTE
  if (!positionsLoaded) return BALANCE_UNLOADED_NOTE
  return NOTE_NO_POSITIONS
}

/**
 * 동시매입을 못 하는 이유. 원인 셋을 갈라 각각 할 일을 붙인다.
 * @param bridgeOk 이번 `/balance` 호출이 `ok` 로 돌아왔는가
 * @param deposit  브리지가 준 예수금(못 받았으면 0)
 * @param price    선택 종목 현재가(못 받았으면 0)
 */
export function buyAllNotice(args: {
  bridgeOk: boolean
  deposit: number
  price: number
}): QuickActionNotice {
  const { bridgeOk, deposit, price } = args
  // 시세는 브리지와 별개 경로다 — 브리지가 멀쩡해도 시세가 없으면 수량을 못 낸다.
  if (!(price > 0)) return NOTE_NO_PRICE
  if (!bridgeOk) return BRIDGE_DOWN_NOTE
  // 브리지가 ok 로 답했는데 0 이면 그건 **집계 결과**다 — 그대로 말한다.
  if (!(deposit > 0)) return NOTE_NO_DEPOSIT
  return null
}
