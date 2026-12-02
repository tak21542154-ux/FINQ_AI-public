// 계좌 「보유종목」 표의 금액 칸 **이름** 한 벌 (조각 ㋿¹⁹³′ᵃ³‴¹ᵇ¹ᶜ², 2026-09-05)
//
// ★무엇이 거짓이었나★ 이 표의 마지막 칸은 늘 「매입총액」이라는 이름으로
//   `avg_price × quantity` 를 찍는다(`app/(tabs)/account.tsx`). 그런데 두 커밋 전
//   (`3b5d83a00`, 조각 ㋿¹⁹³′ᵃ³‴¹ᵇ¹)이 **선물옵션 보유를 이 표에 살려냈고**, 선물옵션은
//   **매도로도 신규 진입**한다. 숏은 산 것이 아니다 — 그 줄에서 「매입총액」은 고객에게
//   「이만큼을 주고 샀다」고 말하는 거짓이다(§178). 숏은 그 돈을 낸 적이 없고
//   증거금을 걸었을 뿐이다.
//
// ★수는 한 자도 안 바꾼다★ `avg_price × quantity` 는 롱이면 매입총액이고 숏이면 진입
//   시점의 명목금액이다 — **둘 다 '진입총액'** 이다. 그래서 고칠 것은 이름 하나뿐이고,
//   무엇이 맞는 수인지를 지어내지 않는다(그 판단은 BACKLOG 조각 ㋿¹⁹³′ᵃ³‴¹ᵇ¹ᶜ¹ 이
//   「집기 전에 재라」로 열어 둔 자리다 — 여기서 답하지 않는다).
//
// ★숏이 없는 표는 글자 한 자도 안 바뀐다★ 국내주식·해외주식·코인만 든 고객(=거의 전부)의
//   화면은 종전 그대로 「매입총액」이다. 이름을 늘 바꾸면 산 것을 산 게 아닌 것처럼 말하게
//   된다 — 반대 방향의 거짓이다.
//
// ★모르는 줄은 숏이 아니다★ 방향 판정은 `holdingPositionSide.isShortSide` 한 벌 그대로다
//   (백엔드 `_position_side_or_none` 과 같은 잣대). 필드가 안 오는 구버전 백엔드에 붙은
//   앱도 종전 화면 그대로다.

import { isShortSide } from './holdingPositionSide';

/** 산 것만 있는 표 — 고치기 전 글자 그대로다. */
export const HOLDING_AMOUNT_HEADER_BUY = '매입총액';
/** 매도 진입(숏)이 섞인 표 — 롱·숏 어느 줄에도 참인 이름이다. */
export const HOLDING_AMOUNT_HEADER_ENTRY = '진입총액';

/** 이 표에 서버가 **숏이라고 말한 줄**이 하나라도 있는가. */
export function hasShortHolding(rows: unknown): boolean {
  if (!Array.isArray(rows)) return false;
  return rows.some(
    (r) => r != null && typeof r === 'object' && isShortSide((r as { position_side?: unknown }).position_side),
  );
}

/**
 * 금액 칸의 이름. 숏이 섞였을 때만 「진입총액」이다.
 * ★값은 부르는 쪽이 그대로 찍는다★ 이 함수는 수를 만들지도, 고치지도 않는다.
 */
export function holdingAmountHeader(rows: unknown): string {
  return hasShortHolding(rows) ? HOLDING_AMOUNT_HEADER_ENTRY : HOLDING_AMOUNT_HEADER_BUY;
}
