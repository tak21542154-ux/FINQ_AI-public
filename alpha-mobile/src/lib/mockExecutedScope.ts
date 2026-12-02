// 모의투자 화면의 「최근 체결」이 **재 본 범위**를 말한다 (2026-09-05, 조각 ㋿¹⁹⁵ᵈ¹ᵃ¹)
//
// ★항목이 「집으려면 먼저 재라 — 그 화면이 **가동 중이 아닌** 모의 인스턴스를 어떻게
//   다루는지부터 세라」고 못박은 그대로 소스로 셌다. 추측 0건.★
//
//   · `app/mock-trading.tsx:205` 는 계좌 화면과 **같은** `api.getExecuted()` 를 부른다.
//   · `alpha-backend/app/api/routes/account.py:236~241` — 인스턴스 체결을 긁는 쪽은
//     `TradingInstanceModel.status == "running"` 으로 **먼저 거르고**, 거기서
//     `instance_manager._runtime.get(inst.id)` 의 살아 있는 broker 만 읽는다.
//   · `instance_manager.py:828` `self._runtime.pop(instance_id, None)` — 중지하면
//     런타임이 사라진다. 일시정지는 런타임을 두지만(`:861` `rt.status = "paused"`,
//     `:863` `inst_db.status = "paused"`) 위 `== "running"` 필터에서 **똑같이 빠진다.**
//   · 체결 목록은 `mock_broker.py:73` `self.orders` 곧 **그 런타임의 메모리**다.
//
// ★그래서 사실은 이렇다★ 모의투자를 멈추거나 일시정지하면, 그 인스턴스가 낸 체결은
//   「최근 체결」에서 **통째로 빠진다.** 그런데 화면은 그 자리에 「체결 없음」(0건)이라고
//   적었다 — 조회 범위 밖이라 안 실린 것을 **없었던 일**로 말한 것이다(§178).
//
// ★계좌 화면의 문장을 그대로 베끼지 않는다★ `executedScope.EXECUTED_SCOPE_NOTE` 는
//   「증권사·거래소로 바로 낸 주문은 이 장부에 안 적힌다」는 **실계좌** 이야기인데,
//   이 화면은 모의투자 전용(`app/mock-trading.tsx:200` `i.is_mock` 필터)이라 그 경고를
//   옮기면 여기서는 **참이 아닌 경고**가 된다. 범위가 다르면 말도 달라야 한다.
//
// ★재 본 것만 말한다★ 멈춘 뒤 그 체결이 어디로 가는지(=`config['mock_state']` 영속화가
//   자동매매 체결까지 담는지)는 이 회차가 재지 않았다. 그래서 「다시 시작하면 돌아옵니다」
//   같은 말은 **쓰지 않는다.** 지금 여기 없다는 것까지만 말한다.

import { EXECUTED_ROUTE } from './accountFailNote';
import type { MockTradingPhase } from './mockTradingLoadState';

/** 이 판정에 필요한 것은 상태 한 칸뿐이다 — 화면의 `Instance` 를 통째로 끌고 오지 않는다. */
export interface MockInstanceStatusLike {
  status?: string | null;
}

/**
 * 「최근 체결」 카드가 실제로 조회한 범위 한 줄.
 *
 * 라우트 이름은 이미 있는 `EXECUTED_ROUTE` 를 그대로 쓴다 — 같은 라우트가 실패
 * 안내(`accountFailNote`)·계좌 화면(`executedScope`)과 다른 이름으로 불리면 안 된다.
 */
export const MOCK_EXECUTED_SCOPE_NOTE =
  `「최근 체결」은 지금 가동 중인 모의투자만 조회합니다` +
  // ★고객 화면에 API 경로를 적지 않는다★ `executedScope` 와 같은 이유다.
  `(${EXECUTED_ROUTE.label}). ` +
  '멈추거나 일시정지한 모의투자의 체결은 여기에 실리지 않습니다 — ' +
  '체결이 없었다는 뜻이 아닙니다.';

/** 서버가 준 상태값이 '가동중' 이라고 **말할 수 있나**. 모르면 `false` 다. */
function isRunning(inst: MockInstanceStatusLike | null | undefined): boolean {
  const s = inst?.status;
  return typeof s === 'string' && s.trim().toLowerCase() === 'running';
}

/**
 * 「최근 체결」 카드 아래에 범위 고지를 붙일 것인가.
 *
 * ★없는 걱정을 만들지 않는다★ 갖고 있는 모의투자가 **전부 가동 중**이면 이 카드는
 * 실제로 전부를 보여 주고 있다 — 그때 경고를 띄우면 고객은 보이는 것마저 의심한다.
 * 하나라도 가동 중이 아닐 때만 말한다.
 *
 * ★조회에 성공했을 때만 말한다★ 못 불러왔는데 「이 카드는 … 조회합니다」라고 하면
 * 고객은 **조회는 됐다**고 읽는다(§178). 그 갈래는 `mockTradingSection` 이
 * 「불러오지 못했습니다 — 0건이라는 뜻이 아닙니다.」로 이미 말하고 있다.
 * 낡은(`stale`) 목록도 마찬가지다 — 지금의 가동 여부를 모른다.
 *
 * ★상태를 모르면 말하는 쪽이다★ `status` 가 없거나 문자열이 아니면 '가동중' 이라고
 * 단정할 근거가 없다. 근거 없이 조용한 것보다 범위를 밝히는 것이 정직하다.
 *
 * @param phase `mockTradingSection` 이 낸 이 화면의 조회 단계.
 * @param instances 이 고객의 모의투자 목록(화면이 이미 손에 들고 있는 것).
 */
export function shouldShowMockExecutedScopeNote(
  phase: MockTradingPhase | null | undefined,
  instances: ReadonlyArray<MockInstanceStatusLike> | null | undefined,
): boolean {
  if (phase !== 'ok') return false;
  if (!Array.isArray(instances) || instances.length === 0) return false;
  return instances.some((i) => !isRunning(i));
}
