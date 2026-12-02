// 폰 「예약매매」 카드의 진입 줄 — ⟪샀는가⟫ 를 어떻게 말할까.
//
// ★왜 생겼나(2026-10-09 · 조각 ᵈʳᵛ-ᶠⁱˡˡˢʳᶜᵖʰⁿ · 소스로 세었다 · 추측 0건)★
// 이 카드는 `entry_fill_confirmed === false` ★하나만★ 보고 글자를 **화면에서 손으로**
// 지었다(`app/(tabs)/scheduled.tsx` — 칸 이름 「접수」/「체결」 · 색 · 「약 」 · 「(확인 중)」).
// 그 전제는 ⟪확정이 아니면 체결 사실도 모른다⟫ 였는데 **엔진에는 그렇지 않은 갈래가 셋**
// 있고, 서버는 그 갈림을 `entry_fill_source` 로 **진작부터 내려주고 있었다**
// (`routes/scheduled_strategy.py:299` · 폰 DTO `src/api/client.ts:2183` 가 값까지
//  적어 두었다) — ★그런데 `app/` 전체에서 그 칸을 읽는 자리가 0건★ 이었다.
//
// ★확정 못 한 것이 ⟪가격뿐⟫ 인 갈래 셋 — 전부 엔진 소스다★
//   ⑴ `balance` :: 당일체결 조회가 stale 할 때 **잔고 교차확인**으로 체결을 확정한다
//      (`scheduled_strategy_engine.py:1489`~`:1500` — `row.status = 'filled'`). 그러고
//      `_sync_strategy_fill` 을 ★`fill_price=0.0`★ 으로 불러 `price_known` 이 거짓이라
//      `entry_fill_confirmed` 는 **안 올라가고 출처만 남는다**(`:933`·`:948`).
//   ⑵ `broker` :: 체결 폴링이 수량은 받고 **가격은 못 받은** 회(`:1442`·`:1453`·`:1464`).
//   ⑶ `reconcile` :: 재기동 대사는 `status == 'filled'` 일 때만 부른다(`:5022`~`:5024`).
//   ⟹ 셋 다 ⟪주식은 실제로 들어왔고, 모르는 것은 체결가 하나⟫ 다.
//      (`assumed_ack` 만 ⟪접수만 됐다⟫ 다 — `_fill_confirmation:887`~`:912` ·
//       `paper` 는 `true` 와만 같이 나와 이 갈래에 못 온다.)
//
// ★무엇이 거짓이었나★ 그 셋에서 카드는 「접수 … @ 약 … (확인 중)」 을 적었다 — 고객은
// ⟪아직 한 주도 안 샀다⟫ 로 읽는다. 그런데 포지션은 **살아 있고 손절선도 이미 돈다**.
//   · 안 샀다고 읽은 고객이 증권사 앱에서 손으로 한 번 더 사면 ★실자금 이중매수★ 다.
//   · 반대로 ⟪진입 전⟫ 으로 보고 기다리는 고객은 **이미 열린 포지션**을 손대지 않는다.
// ★같은 전략을 PC 로 보면 다른 말을 했다★ PC 세 화면은 `ᵈʳᵛ-ᶠⁱˡˡˢʳᶜ`(`31f9da226`) 로
// 「✓ 체결 … @ 약 … (체결가 확인 중)」 이 됐고 ★폰만 「접수」 로 남았다★ — 한 전략이
// 두 기기에서 ⟪샀는가⟫ 를 서로 다르게 말했다.
//
// ★새 낱말은 한 개다★ 칸 이름은 이 카드가 쓰던 「체결」 **그대로**, 가격 접두사도
// 「약 」 **그대로** 쓴다 — 바뀌는 것은 꼬리말 하나이고, 모르는 것을 **이름으로**
// 부른다(「확인 중」 → 「체결가 확인 중」).
//
// ★글자는 폰의 것이고 ⟪판정⟫ 은 PC 와 한 글자도 같다★ 칸 이름이 PC 는 「✓ 체결」·
// 「접수됨」, 폰은 「체결」·「접수」 로 **원래부터** 달랐다(좁은 줄) — 그래서 글자는
// 사본을 안 만들고, ★어느 회를 가르는가★ 는 `scripts/check_qty_text_parity.py` 가
// PC `alpha-desktop/src/lib/entryFillPending.ts` 와 묶는다. 갈라지면 같은 매매를 두
// 기기로 본 고객이 한쪽에서만 ⟪보유 중⟫ 으로 읽는다.
//
// ★모르면 종전 그대로다(§178)★ 구버전 서버는 이 칸들을 안 준다 — `undefined` 인 회는
// ⟪체결 사실을 아는지⟫ 를 가를 근거가 0개라 종전 「접수」 를 지킨다.

/** 체결이 확인된 회의 칸 이름 — 이 카드가 2026-09 부터 쓰던 그 글자다. */
export const ENTRY_FILL_CONFIRMED_LABEL = '체결';

/** 접수만 확인된 회의 칸 이름 — **실패가 아니다**(지정가가 아직 안 닿음). */
export const ENTRY_FILL_PENDING_LABEL = '접수';

/** 접수만 확인된 회의 꼬리말 — ⟪샀는지 자체⟫ 가 미확정이다. */
export const ENTRY_FILL_PENDING_HINT = ' (확인 중)';

/** 체결은 확인됐고 **가격만** 모르는 회의 꼬리말. 모르는 것을 이름으로 부른다. */
export const ENTRY_FILL_PRICE_ONLY_HINT = ' (체결가 확인 중)';

/** 확정 전 가격 앞에 끼우는 글자 — 단정하면 안 된다. */
export const ENTRY_FILL_PENDING_AT_PREFIX = '약 ';

/** 확정 전인데도 ⟪체결 사실은 확인된⟫ 출처. 셋 다 `OrderExecution.status='filled'` 를 거친다. */
export const ENTRY_FILL_QTY_CONFIRMED_SOURCES = ['broker', 'balance', 'reconcile'] as const;

/**
 * 「접수만 됐다」로 읽어야 하는 회인가.
 * @param entryFillConfirmed 서버가 준 `entry_fill_confirmed` 그대로.
 *   `undefined`(구버전 서버)·`true` 는 **false** 를 돌려 종전 꼴을 지킨다.
 */
export function entryFillPending(entryFillConfirmed?: boolean): boolean {
  return entryFillConfirmed === false;
}

/**
 * 「확정은 아직인데, **산 것은 안다**」 인 회인가.
 * `entry_fill_source` 를 안 주는 구버전 서버는 `false` — 종전 「접수」 를 지킨다.
 */
export function entryFillPriceOnlyPending(
  entryFillConfirmed?: boolean,
  entryFillSource?: string,
): boolean {
  if (!entryFillPending(entryFillConfirmed)) return false;
  const src = (entryFillSource || '').trim();
  return (ENTRY_FILL_QTY_CONFIRMED_SOURCES as readonly string[]).includes(src);
}

/**
 * ⟪샀는지 자체를 모르는⟫ 회인가 — 회색 글씨처럼 **「보유 중」으로 읽히는 그림**은
 * 이것으로 가른다. 체결은 알고 가격만 모르는 회는 **보유 중이 맞다**.
 */
export function entryFillQtyPending(
  entryFillConfirmed?: boolean,
  entryFillSource?: string,
): boolean {
  return entryFillPending(entryFillConfirmed)
    && !entryFillPriceOnlyPending(entryFillConfirmed, entryFillSource);
}

/** 진입 줄의 칸 이름 — 접수만이면 「접수」, 그 밖에는 「체결」. */
export function entryFillLabelText(
  entryFillConfirmed?: boolean,
  entryFillSource?: string,
): string {
  return entryFillQtyPending(entryFillConfirmed, entryFillSource)
    ? ENTRY_FILL_PENDING_LABEL
    : ENTRY_FILL_CONFIRMED_LABEL;
}

/**
 * 진입 줄의 꼬리말 — 접수만이면 「 (확인 중)」, 체결은 알고 가격만 모르면
 * 「 (체결가 확인 중)」, 확정이면 빈 글자(0픽셀).
 */
export function entryFillHintText(
  entryFillConfirmed?: boolean,
  entryFillSource?: string,
): string {
  if (!entryFillPending(entryFillConfirmed)) return '';
  return entryFillPriceOnlyPending(entryFillConfirmed, entryFillSource)
    ? ENTRY_FILL_PRICE_ONLY_HINT
    : ENTRY_FILL_PENDING_HINT;
}

/**
 * 가격 앞에 붙는 글자 — 확정 전이면 「약 」 을 끼운다.
 * ★출처를 안 본다★ 체결 사실을 아는 회도 **가격은 가정값**이다(위 갈래 셋 모두
 * `fill_price` 가 0 이라 `entry_fill_price` 는 그 시점 현재가다).
 */
export function entryFillAtPrefix(entryFillConfirmed?: boolean): string {
  return entryFillPending(entryFillConfirmed) ? ENTRY_FILL_PENDING_AT_PREFIX : '';
}
