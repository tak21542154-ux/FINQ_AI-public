/**
 * 모의투자 «되돌리기» 뒤 표에 남은 **되돌리기 전 숫자** 를 지우는 한 벌
 * (2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′).
 *
 * ★지어낸 문제가 아니다 — 세어 보고 적는다★ 종전 `handleResetMock` 은 되돌린 뒤
 * 아무것도 안 불렀고, 그 자리에 「잔고 칸은 이미 도는 폴링이 다시 채운다」는 주석이
 * 있었다. 그 «폴링» 의 정체를 이 회차가 쟀다:
 *   · 주식·모의 계좌의 평가금액·오늘손익을 채우는 곳은 백엔드 스냅샷 **하나뿐**이다
 *     (`instance_sync_engine` → `hooks/useBackendWS.ts:118`).
 *   · 그 엔진의 대상은 `status IN ('running','paused')` 다
 *     (`app/services/instance_sync_engine.py:620`). **중지된 계좌는 한 번도 안 돈다.**
 *   · 목록을 다시 읽어도(`reloadInstances` → `mergeInstanceRows`) 평가금액은
 *     `existing?.totalAsset ?? 0` 으로 **그대로 보존**된다 — 목록 API 에 금액이 없다.
 * 그런데 되돌리기 확인창은 고객에게 **[중지] 뒤에 하라**고 권한다
 * (`mockResetConfirmText`). 즉 권한 대로 한 고객일수록 되돌린 뒤 표의 평가금액·
 * 오늘수익이 «되돌리기 전 숫자» 인 채로 영영 남았다 — 앱을 껐다 켜기 전까지.
 * 「초기화 완료」 토스트 바로 아래에서 그 숫자를 본 고객은 안 되돌아간 것으로 읽는다(§178).
 *
 * ★숫자를 지어내지 않는다★ 백엔드가 되돌리는 잔고는 10,000,000원이지만
 * (`reset_mock_state`), 그 값을 화면이 적으면 **재지 않은 금액을 화면이 짓는** 것이다.
 * 여기서 하는 일은 «아는 척을 거두는 것» 하나다 — 표는 종전부터 못 받은 계좌에
 * 쓰던 「아직 받지 못했습니다」로 돌아간다(`assetMeasured`·`instancePnlView`).
 * 가동 중인 계좌는 1~3초 뒤 스냅샷이 실제 잔고로 다시 채운다.
 *
 * ★폰과 같은 뜻이다★ 폰은 이 자리에서 `refresh()`/`load()` 를 부른다 — 화면에 남은
 * 낡은 잔고가 곧 「안 되돌아갔다」는 두 번째 거짓말이라서다
 * (`alpha-mobile/app/(tabs)/instances.tsx`). PC 는 다시 읽을 곳이 없으므로
 * **모른다고 말하는 것**이 같은 뜻의 가장 정직한 행동이다.
 */

import type { TradingInstance } from '../types'

/** 되돌리기 한 번이 끝난 꼴 — 서버가 답한 회와 예외로 끝난 회 둘뿐이다. */
export type MockResetOutcome =
  | { kind: 'answered'; reset: boolean }
  | { kind: 'thrown'; known: boolean }

/**
 * 화면에 남은 «되돌리기 전 숫자» 를 거둘 회인가.
 *
 * ★서버가 사유를 준 회는 한 글자도 안 바꾼다(§178)★ 400 으로 분명히 거절한 회는
 * 계좌가 그대로라는 뜻이다 — 그 숫자는 여전히 사실이므로 지우면 오히려 거짓말이 된다.
 * 거두는 것은 ⑴ 되돌렸다고 답한 회 ⑵ 되돌아갔는지 **모르는** 회 둘이다.
 */
export function mockResetClearsStale(o: MockResetOutcome): boolean {
  return o.kind === 'answered' ? o.reset : !o.known
}

/** 이 줄이 이미 «못 받았다» 인가 — 그러면 손댈 것이 없다. */
function alreadyUnmeasured(x: TradingInstance): boolean {
  return (
    (x.totalAsset || 0) === 0 &&
    (x.todayProfit || 0) === 0 &&
    (x.todayProfitRate || 0) === 0 &&
    x.assetSynced !== true &&
    x.pnlSynced !== true &&
    x.mockAssetAsOf === undefined
  )
}

/**
 * 되돌린 계좌 한 줄의 «잰 값» 표시를 거둔 새 목록.
 *
 * @param list   지금 스토어에 있는 목록
 * @param instId 되돌린 계좌의 로컬 id
 * @returns 바뀐 것이 있으면 새 배열, 없으면 **받은 배열 그대로**(참조 동일).
 *
 * ★안 바뀐 회차는 참조를 갈지 않는다★ 저사양 PC 에서 이 목록은 표·타일·탭줄이
 * 함께 구독한다 — 같은 내용으로 새 배열을 내면 화면 셋이 헛되이 다시 그려진다.
 *
 * ★거래소 연결 상태는 안 건드린다★ `coinConnected`·`coinBalanceReason` 은 «잔고가
 * 얼마인가» 가 아니라 «이을 수 있는가» 다. 모의 계좌는 서버가 일부러 안 물어보는
 * 갈래라(`mock_adapter`) 어차피 켜지지 않는다.
 */
export function clearedMockResetStale(
  list: ReadonlyArray<TradingInstance>,
  instId: string,
): TradingInstance[] {
  const i = list.findIndex((x) => x.id === instId)
  if (i < 0) return list as TradingInstance[]
  if (alreadyUnmeasured(list[i])) return list as TradingInstance[]
  const out = list.slice()
  out[i] = {
    ...list[i],
    totalAsset: 0,
    todayProfit: 0,
    todayProfitRate: 0,
    // `undefined` 는 「한 번도 받은 적 없다」다 — `false` 와 달리 종전 생성 경로가
    // 쓰던 값 그대로라, 표·타일·탭줄이 이미 아는 갈래로 그대로 떨어진다.
    assetSynced: undefined,
    pnlSynced: undefined,
    // 멎은 모의 계좌의 «마지막으로 잰» 금액도 같이 거둔다 (2026-09-18 · ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹).
    // 안 지우면 금액만 0 이 되고 「9월 17일 15:30 에 마지막으로 잰 …」 한 줄이 남아,
    // 방금 되돌린 계좌가 그때 값을 여전히 쥔 것처럼 읽힌다(§178).
    mockAssetAsOf: undefined,
  }
  return out
}
