// 폰 「예약 매매 등록」 ‹진입 조건 값› 칸 — [등록]·[미리보기] 를 누르기 전에 막을 것 (순수 판정)
//
// ★지어낸 문제가 아니다 — 소스로 셌다(2026-10-04 · 추측 0건)★
//   폰의 검사는 등록·미리보기 양쪽에서 **이 한 줄뿐**이었다 ::
//       needsValue && (!entryValue || Number(entryValue) <= 0)
//   그래서 아래 둘이 **그대로 서버로 나간다** ::
//     ⑴ `'.'`·`'-'`·`'abc'` — `!entryValue` 는 거짓이고 `Number('.')` 은 `NaN` 이라
//        `NaN <= 0` 도 거짓이다 ⟹ 통과한다. `JSON.stringify` 가 `NaN` 을 **`null`**
//        로 싣고, 백엔드 `entry_value: float = 0.0` 은 그것을 **422** 로 거절한다.
//        `entry_value` 는 `strategySubmitFail.SUBMIT_FIELD_LABEL` 에 **0개**라
//        고객이 읽는 말이 ★「entry_value」 칸의 값이 규칙에 맞지 않습니다★ 였다 —
//        영문 백엔드 칸 이름이 그대로 고객 화면에 섰다.
//     ⑵ `RSI 임계 300`·`장기 MA 3` — 범위를 보는 자리가 폰에 **0곳**이라 [등록] 을
//        누른 뒤에야 서버 400 으로 되돌아온다(미리보기도 같다).
//
// ★서버는 이미 제대로 막는다 — 그래서 문구를 새로 만들지 않는다(§178)★
//   `alpha-backend/app/api/routes/scheduled_strategy.py:_entry_value_guard` 가
//   등록(`:660`)·미리보기(`:1613`) 양쪽에 걸려 있고, 그 머리말이 왜 범위를 보는지
//   적어 두었다 — 엔진 `_entry_met` 은 `5 <= ev <= 120` 이 아닌 장기 MA 를 ★조용히
//   20 으로★ 바꾸고, RSI 는 100 을 넘을 수 없으니 임계 150 은 `cur <= 150` 이
//   ★항상 참★ 이라 과매도를 기다리는 대신 다음 점검에서 곧바로 매수한다.
//   ⟹ 아래 두 문장은 **그 서버가 주는 글자 그대로**다. 막는 자리가 앞으로 당겨졌을
//      뿐이라 고객이 읽는 말은 한 글자도 바뀌지 않는다.
//
// ★PC 와 같은 세 갈래를 쓴다★ `alpha-desktop/src/lib/scheduledEntry.ts`
//   `scheduledEntryValueError` — 빈칸 힌트(`scheduledEntryValueEmptyHint`)·범위
//   문구(`scheduledEntryValueRangeError`) 두 조각은 PC 사본과 글자가 같다
//   (`scripts/check_qty_text_parity.py` 가 지킨다). 빈칸 갈래가 조건과 무관하게
//   한 마디뿐이던 것(BACKLOG `ᵈʳᵛ-ᵉⁿᵗˢʷᵛᵃˡ` 남은 조각 ㊁)을 2026-10-27 에 포팅했다.
//
// ★이 파일은 주문에 한 글자도 끼어들지 않는다★ 돌려주는 것은 **고객이 읽을 문장**
//   뿐이고, 값을 고쳐 보내지 않는다 — 화면과 다른 전략이 등록되는 것이 결함이다.

/**
 * 값이 빈칸·글자·0 일 때 띄울 힌트 — 조건마다 무엇을 넣는 칸인지 짚어 준다.
 *
 * ★PC 사본과 글자가 같아야 한다★ `alpha-desktop/src/lib/scheduledEntry.ts`
 *   `scheduledEntryValueEmptyHint` · `scripts/check_qty_text_parity.py`
 */
export function scheduledEntryValueEmptyHint(t: string): string {
  if (t === 'rsi_below') return 'RSI 임계값 입력 (0~100)'
  if (t === 'ma_cross_up') return '장기 MA 기간 입력 (5~120)'
  return '진입 가격 입력'
}

/**
 * 값이 서버 범위를 벗어났을 때 띄울 문구 — 백엔드 `_entry_value_guard` 의 400
 * 문장 그대로다(`scheduled_strategy.py` — 바이트까지 맞춘다).
 *
 * ★PC 사본과 글자가 같아야 한다★ `alpha-desktop/src/lib/scheduledEntry.ts`
 *   `scheduledEntryValueRangeError` · `scripts/check_qty_text_parity.py`
 */
export function scheduledEntryValueRangeError(t: string, v: number): string | null {
  if (t === 'rsi_below' && v > 100) {
    return 'RSI 임계값은 100 이하여야 합니다. (100 초과는 항상 충족되어 즉시 매수됩니다)'
  }
  if (t === 'ma_cross_up' && (v < 5 || v > 120)) {
    return '장기 이동평균 기간은 5~120 사이여야 합니다.'
  }
  return null
}

/** 빈칸·글자·0 갈래 중 가격 조건(그 외 조건 포함)이 받는 말 — 등록 화면이 이 값으로 사유를 가른다. */
export const SCHEDULED_ENTRY_VALUE_EMPTY = scheduledEntryValueEmptyHint('market');

/**
 * 진입 조건이 **값을 쓰는가** — `app/scheduled-new.tsx` 의 `ENTRY_TYPES[].needsValue`
 * 와 같은 집합이고, 백엔드 `_ENTRY_VALUE_LABEL` 이 값을 요구하는 그 행들이다.
 *
 * ★`finq_condition` 은 넣지 않는다★ 그 칸은 가격도 임계값도 아니라 **조건식 ID** 라
 * 숫자 칸을 내주지 않는다 — 고르는 자리는 조건식 목록이고 검사는
 * `finqConditionEntry.finqConditionEntryBlockNote` 가 따로 한다.
 */
const VALUE_RANGE_TYPES = new Set(['rsi_below', 'ma_cross_up']);

/**
 * ‹진입 조건 값› 칸이 지금 서버에 거절당할 값인가.
 *
 * @param entryType `ENTRY_TYPES[].id`
 * @param raw       입력칸의 **글자 그대로**(다듬지 않는다)
 * @param needsValue 그 조건이 값을 쓰는가(`ENTRY_TYPES[].needsValue`)
 * @returns 막을 사유 한 줄. 막을 것이 없으면 `null`.
 *          빈칸·글자·0 갈래는 PC 처럼 조건별 힌트다(`scheduledEntryValueEmptyHint`) —
 *          값 없는 조건은 `SCHEDULED_ENTRY_VALUE_EMPTY` 와 같은 문구를 받는다.
 */
export function scheduledEntryValueError(
  entryType: string,
  raw: string,
  needsValue: boolean,
): string | null {
  if (!needsValue) return null;
  const v = Number(raw);
  // ★`Number('.')`·`Number('-')` 은 `NaN` 이다★ 종전 한 줄(`Number(raw) <= 0`)이
  //   놓치던 바로 그 갈래 — 여기서 `Number.isFinite` 로 센다.
  if (!String(raw ?? '').trim() || !Number.isFinite(v) || v <= 0) {
    return scheduledEntryValueEmptyHint(entryType);
  }
  if (!VALUE_RANGE_TYPES.has(entryType)) return null;
  return scheduledEntryValueRangeError(entryType, v);
}
