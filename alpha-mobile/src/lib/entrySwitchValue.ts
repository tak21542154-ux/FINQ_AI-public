// 폰 「예약 매매 등록」 ‹진입 조건› 버튼을 **바꿀 때** ‹값› 칸에 남길 것 — 순수 판정
//
// ★지어낸 문제가 아니다 — 소스로 셌다(2026-10-04 · 추측 0건)★
//   고치기 전 `app/scheduled-new.tsx` 의 버튼 `onPress` 는 이것뿐이었다 ::
//       setEntryType(et.id);
//       if (et.valueDefault) setEntryValue(et.valueDefault);
//   `ENTRY_TYPES` 에서 `valueDefault` 를 가진 것은 **둘뿐**이다(`rsi_below`='30' ·
//   `ma_cross_up`='20'). 그래서 ★그 둘에서 나가는 전환은 값이 그대로 남는다★ ::
//     「RSI≤」(30) → 「가격이상」  ⟹ 진입가 **30원**
//     「MA골든」(20) → 「가격이하」 ⟹ 진입가 **20원**
//   폼의 유일한 검사는 `Number(entryValue) <= 0` 하나라(`scheduled-new.tsx:916`)
//   30·20 은 **그대로 통과**하고, 서버도 `entry_value: float` 에 범위가 없다
//   (`routes/scheduled_strategy.py:109`).
//
// ★고객이 겪는 일 — 두 갈래 다 실제 피해다★
//   · 「가격이상 30원」 :: 삼성전자 현재가 70,000 ≥ 30 이라 ★조건이 처음 점검에서
//     바로 참★ 이다 — RSI 30 에 걸리는 눌림목을 사려던 고객이 ★지금 이 값에 즉시
//     진입★ 한다(엔진 `_check_entry_condition`).
//   · 「가격이하 30원」 :: 영원히 참이 되지 않아 ★「감시중」 으로 몇 달을 선다★.
//
// ★PC 는 이 결함이 ★없다★ — 그 쪽이 먼저 고쳤고, 글자까지 같은 규칙이다★
//   `alpha-desktop/.../ScheduledStrategyPanel.tsx` `pickEntryType` ::
//     「조건을 바꾸면 **직전 조건의 값이 그대로 남는다** — RSI 30 을 넣었다가
//      '가격이하'로 바꾸면 진입가 30 원이 된다.」
//   ⟹ 이 파일은 그 세 갈래를 폰으로 옮긴 것이다. 새 규칙 0개 · 새 문구 0글자.
//
// ★이 파일은 주문에 한 글자도 끼어들지 않는다★ 돌려주는 것은 ‹값› 칸의 글자뿐이고,
//   `side`·`quantity`·`credit` 을 만들거나 바꾸지 않는다.

import { entryValueIsPrice } from './entryPriceUnit';

/** `ENTRY_TYPES` 한 행에서 이 판정에 필요한 두 칸만. */
export interface EntrySwitchSpec {
  /** 엔진이 `entry_value` 를 읽는 조건인가(`ENTRY_TYPES[].needsValue`). */
  needsValue: boolean;
  /** 그 조건으로 갈 때 채워 줄 기본값(`ENTRY_TYPES[].valueDefault`). */
  valueDefault?: string;
}

/**
 * 진입 조건을 `prev` → `next` 로 바꿀 때 ‹값› 칸에 넣을 글자.
 *
 * @returns `null` 이면 **지금 값을 그대로 살린다**(가격↔가격 전환뿐이다).
 *          그 밖에는 돌려준 글자로 **덮어쓴다**(`''` 는 비우라는 뜻이다).
 *
 * 세 갈래는 PC `pickEntryType` 과 순서까지 같다 ::
 *   ① 값을 안 쓰는 조건(MACD골든·볼린저하단·즉시·조건검색식)으로 가면 **비운다** —
 *      남겨 두면 그 뒤에 가격 조건으로 돌아갈 때 그 숫자가 가격이 된다.
 *   ② 둘 다 가격(가격이하 ↔ 가격이상)이면 **살린다** — 흔한 전환이고 같은 뜻의 값이다.
 *   ③ 그 밖에는 그 조건의 기본값(없으면 빈칸)으로 **덮는다** — RSI 30 이 진입가 30원이
 *      되는 길을 여기서 끊는다.
 */
export function entrySwitchValue(
  prev: string,
  next: string,
  spec: EntrySwitchSpec | null | undefined,
): string | null {
  if (!spec?.needsValue) return '';
  if (entryValueIsPrice(next) && entryValueIsPrice(prev)) return null;
  return spec.valueDefault ?? '';
}
