// 폰 주문 화면 「증권사·거래소 미체결 주문」 칸 — 스스로 다시 묻는 주기 (순수)
//
// ★왜 이 파일이 생겼나(2026-09-18 · 소스로 셌다 · 조각 ᶜᵖⁿ-b⁶ᵃ³ˣ)★
// 앞 회차(`60b288633`)는 이 칸에 「HH:MM 에 받은 목록입니다」 한 줄을 붙여
// «낡았을 수 있다» 는 것을 **밝히기만** 했다. 밝혀도 값은 그대로다 — 고객은
// 10분 전 「걸려 있는 미체결 주문이 없습니다」를 읽고 같은 지정가를 한 번 더
// 건다(실자금 이중주문). 이 칸은 읽기 전용 조회라, 다시 묻는 것만으로 그 일이
// 사라진다.
//
// ★주기를 새로 정하지 않았다 — 이미 정해져 있었다(실측)★ **같은 엔드포인트**
// (`GET /api/instances/{id}/open-orders`)를 부르는 자리가 이 앱·PC 에 셋 더 있고
// 셋 다 **15초**다:
//   · 폰 「인스턴스」 탭 카드 — `app/(tabs)/instances.tsx` `useFocusInterval(…, 15000)`
//   · PC 주식 주문 패널 — `components/trading/OrderPanel.tsx` `setVisibleInterval(load, 15_000)`
//   · PC 코인 주문 패널 — `components/trading/CoinOrderPanel.tsx` 같은 값
// 주문 화면만 폴링이 **0줄**이었다. 같은 칸이 화면마다 다른 나이를 갖고 있었던 것이다.
//
// ★배터리 규약도 이미 있다★ `useFocusInterval` 은 화면을 떠나거나 앱이 백그라운드로
// 가면 멈추고, 돌아오면 즉시 한 번 맞춘다(메모리 `low-spec-desktop-perf` 의
// 「가려지면 정지」와 같은 규칙). 새로 지은 규약이 0개다.
//
// ★위 「미체결」 표는 안 건드린다★ 그 표에는 [취소]·[정정]·[전량] 이 붙어 있고
// 셋 다 고객이 고른 줄(`order_number`)을 전제한다 — 손 아래에서 표가 바뀌면 고른
// 줄이 사라지거나 다른 주문으로 바뀐다. PC 는 그 자리에 «확인창이 떠 있는 동안
// 값이 달라지면 막는» 가드가 따로 있고(조각 ⓡ-1ᵃ′ᶜ) 폰에는 그것이 없다.
// 이 칸은 버튼이 0개인 읽기 전용이라 그 위험이 없다.

/** 이 칸을 다시 묻는 주기. 위 세 자리와 **같은 값**이다. */
export const OPEN_ORDERS_REFRESH_MS = 15_000;

/**
 * 같은 값을 두 번 부르지 않는 최소 간격.
 *
 * ★왜 필요한가★ 화면이 뜨는 순간 두 곳이 같이 부른다 — 대상 계좌가 정해질 때
 * 도는 `useEffect` 와, 화면에 들어온 순간 한 번 맞추는 `useFocusInterval` 이다.
 * 막지 않으면 주문 화면을 열 때마다 **거래소 조회가 두 번** 나간다.
 */
export const OPEN_ORDERS_MIN_GAP_MS = 3_000;

/**
 * 자동 갱신 회차에 실제로 물어볼 것인가.
 *
 * @param lastAskedAt 마지막으로 **물어본**(응답이 아니라 요청을 낸) 시각. 없으면 `null`.
 * @param now 지금(epoch ms).
 *
 * ★막는 것은 «방금 물어본» 회뿐이다★ 폰 시계가 뒤로 점프해 간격이 음수로 나오면
 * 막지 않는다 — 막으면 그 화면의 칸이 영영 안 갱신된다.
 */
export function shouldAutoRefreshOpenOrders(
  lastAskedAt: number | null,
  now: number,
): boolean {
  if (lastAskedAt === null || !Number.isFinite(lastAskedAt) || lastAskedAt <= 0) return true;
  if (!Number.isFinite(now)) return true;
  const gap = now - lastAskedAt;
  if (gap >= 0 && gap < OPEN_ORDERS_MIN_GAP_MS) return false;
  return true;
}

/**
 * 칸 꼬리 한 줄의 뒷문장.
 *
 * ★수를 두 번 적지 않는다★ 주기 상수에서 만든다 — 손으로 적으면 주기를 바꿀 때
 * 글자가 남아 화면이 없는 주기를 말하게 된다(§178). 시험이 둘을 대조한다.
 */
export const OPEN_ORDERS_AUTO_REFRESH_HINT =
  `이 칸은 ${OPEN_ORDERS_REFRESH_MS / 1000}초마다 스스로 새로 받습니다(화면을 떠나면 멈춥니다).`;
