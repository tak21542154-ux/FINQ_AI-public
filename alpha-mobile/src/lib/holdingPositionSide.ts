// 보유 한 줄의 **진입 방향** 표기 한 벌 (조각 ㋿¹⁹³′ᵃ³‴¹ᵇ¹, 2026-09-05)
//
// ★무엇이 없었나★ 선물옵션 인스턴스를 돌리는 고객의 계좌 '잔고' 에는 포지션이 **한 줄도**
//   없었다. `kis_derivatives_broker.get_holdings` 가 종목코드를 `symbol` 로만 실었고,
//   `/api/account/holdings` 는 `code`/`stock_code`/`shcode` 만 읽어 그 줄을 버렸기 때문이다.
//
// ★그런데 살려내기만 하면 더 나빴다★ 선물옵션은 **매도로도 신규 진입**한다
//   (KIS `SLL_BUY_DVSN_CD` 01 매도 / 02 매수). 방향을 안 적으면 숏 포지션이 잔고 표에서
//   롱과 똑같이 생겼다 — 값이 반대로 움직이는 보유를 반대로 읽는 것이라, 줄이 아예 없는
//   것보다 나쁘다. 그래서 백엔드가 `position_side` 를 함께 주고(§178 — 모르면 `null`),
//   여기서 그 줄에만 방향을 적는다.
//
// ★말을 새로 짓지 않았다★ `'long'`/`'short'` 는 백엔드
//   `engine/futures_strategy_engine.PositionSide` 가 이미 쓰는 그대로다. 화면 글자
//   「매도 진입(숏)」·「매수 진입」 은 이 주문 화면들이 쓰는 매수/매도와 같은 말이다.
//
// ★모르는 줄에는 아무 말도 안 한다★ 주식·코인 현물에는 방향이라는 개념이 없고, DB 누적
//   장부에도 그 컬럼이 0개다. 구버전 백엔드에 붙은 앱이면 필드 자체가 오지 않는다.
//   그런 줄에 「매수 진입」을 찍으면 없는 사실을 만드는 셈이다 — 고치기 전과 똑같이 둔다.

/** 서버가 방향을 말한 줄에만 붙는 글자. 안 말했거나 모르는 말이면 `null`(§178). */
export function holdingSideLabel(positionSide?: unknown): string | null {
  if (typeof positionSide !== 'string') return null;
  const v = positionSide.trim().toLowerCase();
  if (v === 'short') return '매도 진입(숏)';
  if (v === 'long') return '매수 진입';
  // 모르는 말은 방향을 지어내지 않는다 — 백엔드 `_position_side_or_none` 과 같은 판정이다.
  return null;
}

/** 이 방향이 **숏**인가. 색을 가르는 자리에서만 쓴다(모르면 숏이 아니다 ≠ 롱이다). */
export function isShortSide(positionSide?: unknown): boolean {
  return holdingSideLabel(positionSide) === '매도 진입(숏)';
}
