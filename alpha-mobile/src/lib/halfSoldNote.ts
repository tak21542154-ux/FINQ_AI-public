// 폰 예약매매 **카드** — 「체결 N @ 가격」 의 N 이 ⟪지금 남은 보유⟫ 라는 고지 (2026-10-07)
//
// ★PC 한 벌의 사본이다 — 글자를 두 벌로 짓지 않았다★
// 원본은 `alpha-desktop/src/lib/halfSoldNote.ts` 의 `halfSoldEntryQtyNote` 다
// (`ed5816d98` 에서 세우고 `b11d1c4b2` 에서 PC 예약매매 패널이 같이 쓴다).
// 폰에는 전략 상세 화면이 없으므로 상세용 `halfSoldNote` 는 옮기지 않았다 —
// 이 카드가 그 사실을 볼 수 있는 폰의 유일한 자리다
// (`buyAtCloseSaved`·`sellAtCloseSaved` 와 같은 꼴의 사본).
//
// ★근거(2026-10-07 · 소스로 셌다 · 추측 0건)★
//  ⑴ ★엔진이 「체결」 로 찍히는 그 수를 깎는다★ 절반이 팔리면
//    `s.entry_fill_qty = (s.entry_fill_qty or 0) - sell_qty` 다
//    (`app/engine/scheduled_strategy_engine.py:3371`) · 같은 자리에서
//    `half_sold = True` 가 박혀(`:3372`·`:3377`) 그 회차에 다시 평가되지 않는다
//    (문은 `if strategy.half_sell_pct and not strategy.half_sold` · `:4834`).
//    False 로 돌아오는 자리는 새 진입(`:2414`)·분할매수 1차(`:3742`)·
//    반복매매 재무장(`:4948`) ★셋뿐★ 이다.
//  ⑵ ★폰 카드가 그 수를 그대로 찍는다★
//    `scheduledQtyText(s.entry_fill_qty, s.asset_class) @ …`
//    (`app/(tabs)/scheduled.tsx:1628`) · 가격 칸은 `entry_fill_price` 라
//    ★진입가 그대로★ 다 — 수량만 절반이다.
//  ⑶ ★서버는 진작부터 싣고 있었고 폰은 두 칸을 통째로 버렸다★
//    `"half_sold"`(`routes/scheduled_strategy.py:272`) ·
//    `"half_sell_pct"`(`:255`) 가 조회마다 내려온다. 그런데
//    `grep -rn 'half_sold\|halfSold' alpha-mobile/` → ★주석 한 줄★
//    (`halfSellEntry.ts:26`) 뿐이고 `ScheduledStrategyDto` 에 두 칸이 ★0개★ 였다.
//
// ★PC 가 세어 둔 전제 한 가지는 실측 결과 ⟪틀렸다⟫ — 기록으로 남긴다★
// BACKLOG 조각 `ᵈʳᵛ-ʰᶠˢˡᵈᵏᵗʸ³` 의 ㊀ 은 이 카드의 칸 이름을 「진입」 이라고 적었다.
// 실제로는 ★「체결」(확인됨) 또는 「접수」(ack 만)★ 다(`scheduled.tsx:1617`).
// ⟹ ★거짓말의 꼴이 PC 보다 더 나쁘다★ 「체결 50 @ 10,000」 은 ⟪체결 기록이 50주⟫
// 라고 단정하는 글자다 — 산 것은 100주였다. 그래서 칸 이름은 부르는 쪽이
// 넘기고(아래 `qtyLabel`), 이 한 벌은 이름을 제가 지어 적지 않는다.
//
// ★모르면 침묵한다(§178)★ `half_sold === true` ★그 값일 때만★ · 보유가 남은
// 갈래에서만 · 화면에 실제로 수가 찍혀 있을 때만(`qty > 0`) 적는다. 구버전 서버가
// 칸을 안 주면 0픽셀이고, `false` 를 「아직 안 나갔습니다」 로 바꿔 적지도 않는다.

/**
 * 이 줄을 세우는 상태 — ★보유가 남아 있는 갈래만★ 이다.
 *
 * `entered`(보유 중)·`exiting`(분할매도 중)·`paused`(멈춰 둔 보유)에서는
 * 「체결 수가 줄어 있는 까닭」 이 지금도 참이다. 청산·만료·취소된 전략에 이 말을
 * 적으면 지난 이야기를 지금 일처럼 적는 꼴이고, `pending_entry`·`entering` 은
 * 엔진이 `half_sold` 를 False 로 되돌려 둔 자리라 애초에 안 걸린다.
 */
const LIVE_HOLD_STATUS = new Set(['entered', 'exiting', 'paused']);

export interface HalfSoldEntryQtyNoteInput {
  /** `s.half_sold`. 구버전 서버는 안 내려준다(`undefined`) — 그때는 침묵한다. */
  halfSold?: boolean | null;
  /** `s.half_sell_pct`. 못 읽으면 숫자를 적지 않는다. */
  halfSellPct?: number | null;
  /** `s.status`. 보유가 아직 남아 있는 갈래에만 할 이야기다. */
  status?: string | null;
  /** 화면이 지금 찍고 있는 수 — `s.entry_fill_qty`. 0·못 읽음이면 0픽셀이다. */
  qty?: number | null;
  /**
   * 그 수에 붙어 있는 칸 이름 — 폰 카드는 「체결」 또는 「접수」 다.
   * 안 주면 「위 수」 로 적는다. ★화면에 실제로 찍힌 글자만 넘긴다★
   */
  qtyLabel?: string | null;
}

/**
 * 「체결 N주 @ 가격」 아래에 적을 한 줄 — 그 N 이 ⟪지금 남은 보유⟫ 라는 사실.
 *
 * @returns 할 말이 없으면 `null`(0픽셀).
 */
export function halfSoldEntryQtyNote(input: HalfSoldEntryQtyNoteInput): string | null {
  // ★`true` 그 값만 센다★ 멀쩡한 체결 기록에 「줄어 있습니다」 를 적으면 고객은
  //   제가 산 수를 의심한다 — 그쪽으로는 틀리지 않는다(§178).
  if (input.halfSold !== true) return null;

  const status = typeof input.status === 'string' ? input.status.trim() : '';
  if (!LIVE_HOLD_STATUS.has(status)) return null;

  // ★화면이 수를 안 찍는 회에는 바로잡을 것이 없다★
  const qty = typeof input.qty === 'number' && Number.isFinite(input.qty) ? input.qty : null;
  if (qty === null || qty <= 0) return null;

  const label = (input.qtyLabel ?? '').trim();
  const ref = label ? `「${label}」 의 수` : '위 수';

  const pct =
    typeof input.halfSellPct === 'number' &&
    Number.isFinite(input.halfSellPct) &&
    input.halfSellPct > 0
      ? `(${input.halfSellPct}%)`
      : '';

  return (
    `${ref}는 ⟪지금 남은 보유⟫ 입니다 — 절반매도${pct}가 이번 회차에 이미 한 번 나가 ` +
    '진입 때 체결된 수보다 줄어 있습니다(덜 사진 것이 아닙니다). ' +
    '가격은 진입 때 그대로입니다.'
  );
}

/* ─────────────────────────────────────────────────────────────────────────────
 * 조각 ᵈʳᵛ-ʰˢᵖʰⁿᵏⁱⁿᵈ — ★폰 카드는 절반익절이 ⟪나가기 전⟫ 을 0글자로 두었다★
 *
 * 위 `halfSoldEntryQtyNote` 는 ⟪이미 나간 뒤⟫ 만 말한다(`half_sold === true`).
 * 그래서 ★아직 안 나간★ 전략을 폰에서 보는 고객에게는 절반익절이 걸려 있다는
 * 사실이 ⟪0픽셀⟫ 이었다.
 *
 * ★★§178 — 근거는 전부 소스다(추측 0건 · 2026-10-09)★★
 *  ⑴ ★폰 카드가 매도조건을 한 줄로 찍는다★ `app/(tabs)/scheduled.tsx:1732` ::
 *    「매도조건  TP +2.0% / SL -1.5%」(`exitSavedTpText`·`exitSavedCutText`) —
 *    절반익절이 걸린 전략도 ★같은 글자★ 다.
 *  ⑵ ★그런데 그 전략은 거기서 전량이 나가지 않는다 — 엔진이 먼저 절반을 판다★
 *    `scheduled_strategy_engine.py:4823` `if strategy.half_sell_pct and not
 *    strategy.half_sold and (strategy.entry_fill_price or 0) > 0:` ·
 *    `:4824` `profit_pct = (current_price / strategy.entry_fill_price - 1) * 100` ·
 *    `:4825` `if profit_pct >= strategy.half_sell_pct:` → `_execute_half_sell` ·
 *    그리고 성공한 그 사이클은 ★`return` 한다★(`:4833`~`:4834`) — TP/SL 평가는 다음
 *    사이클이고, 남은 절반이 그때 「매도조건」 으로 나간다.
 *    파는 수량은 `int(total / 2)`(`:3244`) — ★언제나 절반이고 고를 수 없다★.
 *  ⑶ ★폰에 그 사실을 적는 자리를 전수로 셌다 — 0곳이다★
 *    `grep -rn 'half_sell_pct|halfSell|절반매도' alpha-mobile/app alpha-mobile/src`
 *    → 등록 폼(`scheduled-new.tsx` · 「평단 대비 +N% 도달 시 절반 먼저 매도」)과
 *    이 카드의 ✂ 줄(`half_sold === true` 에만 선다)뿐이다. ⟹ ★등록을 PC 에서
 *    했거나 등록한 뒤에 폰으로 보는 고객은 읽을 자리가 없었다★.
 *    ★폰에는 전략 상세 화면이 없다★ 이 카드가 그 자리다.
 *  ⑷ ★PC 짝은 있다★ 전략 상세의 같은 한 벌(`alpha-desktop/src/lib/halfSoldNote.ts`
 *    의 `halfSellTriggerNote` · `c119ff288`) — 그쪽은 화면에 「절반매도 N%」 칸이
 *    ★찍혀 있어★ 그 칸을 가리킨다. ★폰에는 그 칸이 0개★ 라 같은 문장을 쓸 수
 *    없다(화면에 없는 글자를 가리키지 않는다) — 그래서 문장만 이 자리에서 짓고
 *    판정(상태 집합·`half_sold` 우선)은 PC 와 같은 꼴을 따른다.
 *
 * ★모르면 침묵한다(§178)★ 수를 못 읽으면 0픽셀 · `half_sold === true` 면 0픽셀
 * (그 회는 위 ✂ 줄의 차례다 — 두 줄이 같이 서지 않는다) · 청산·만료·취소된
 * 전략에도 0픽셀(앞으로 나갈 일이 없는 문을 설명하지 않는다).
 * ★그리고 ⟪엔진이 이 문을 아예 평가하지 않는 전략⟫ 에도 0픽셀이다★ 자동보유선이
 * 켜져 있으면 엔진은 그 분기에서 매 폴링 `return` 하고(`:4820`) 절반매도·TP·트레일링을
 * ★평가조차 하지 않는다★(`scheduled_strategy_engine.py:3002~3030` · 같은 사실을
 * `autoHoldNote.ts` 가 바로 아래 줄에서 말한다) — 그 회에 「절반이 먼저 나갑니다」
 * 를 적으면 거짓말이다.
 */

/**
 * 절반매도가 ★아직 나가지 않은★ 갈래 — 이 문이 앞으로 평가될 상태만 담는다.
 *
 * 엔진의 `ACTIVE_STATUSES`(`scheduled_strategy_engine.py:72` ::
 * `pending_entry`·`entered`·`entering`·`exiting`)에 ⟪멈춰 둔 보유⟫(`paused`)를
 * 더한 것이다 — 멈춘 전략도 다시 켜면 같은 문을 지난다. PC 한 벌과 같은 집합이다.
 */
const PRE_HALF_SELL_STATUS = new Set([
  'pending_entry',
  'entering',
  'entered',
  'exiting',
  'paused',
]);

export interface HalfSellArmedNoteInput {
  /** `s.half_sell_pct`. 못 읽으면 0픽셀 — 지어낸 수를 적지 않는다. */
  halfSellPct?: number | null;
  /** `s.half_sold`. `true` 면 위 ✂ 줄의 차례다 — 여기는 0픽셀. */
  halfSold?: boolean | null;
  /** `s.status`. 이 문이 앞으로 평가될 갈래에만 할 이야기다. */
  status?: string | null;
  /**
   * `s.auto_hold_enabled`. `true` 면 엔진이 절반매도를 ★평가조차 하지 않는다★ —
   * 0픽셀이고, 그 사실은 바로 아래 자동보유선 줄이 말한다.
   */
  autoHoldEnabled?: boolean | null;
  /**
   * 화면에 실제로 찍혀 있는 매도조건 줄의 이름 — 폰 카드는 「매도조건」 이다.
   * 안 주면 「매도조건」 으로 적는다. ★화면에 찍힌 글자만 가리킨다★
   */
  exitLabel?: string | null;
}

/** 안 넘겼을 때 가리킬 줄 이름 — 이 카드에 찍혀 있는 글자와 같다. */
export const HALF_SELL_ARMED_DEFAULT_EXIT_LABEL = '매도조건';

/**
 * 폰 카드 「매도조건」 줄 아래에 적을 한 줄 — ⟪그 줄에서 전량이 나가지 않는다⟫.
 *
 * @returns 할 말이 없으면 `null`(0픽셀).
 */
export function halfSellArmedNote(input: HalfSellArmedNoteInput): string | null {
  // ★수를 못 읽으면 설명할 수도 없다★ 절반익절을 안 걸어 둔 전략이 대부분이다.
  const pct =
    typeof input.halfSellPct === 'number' &&
    Number.isFinite(input.halfSellPct) &&
    input.halfSellPct > 0
      ? input.halfSellPct
      : null;
  if (pct === null) return null;

  // ★이미 나간 회는 위 ✂ 줄이 말한다★ 두 줄이 같이 서면 서로 어긋난다.
  if (input.halfSold === true) return null;

  // ★엔진이 이 문을 아예 안 지나는 전략★ — 자동보유선은 정규 매도를 전담한다.
  if (input.autoHoldEnabled === true) return null;

  const status = typeof input.status === 'string' ? input.status.trim() : '';
  if (!PRE_HALF_SELL_STATUS.has(status)) return null;

  const exit = (input.exitLabel ?? '').trim() || HALF_SELL_ARMED_DEFAULT_EXIT_LABEL;

  return (
    `이 전략은 절반익절이 걸려 있습니다 — 평단보다 ${pct}% 오르면 그때 ⟪보유의 절반⟫ 이 ` +
    `먼저 나갑니다(수량은 언제나 절반이고 고를 수 없습니다). 위 「${exit}」 은 ` +
    '그 뒤 남은 절반에 걸리고, 절반익절은 한 회차에 한 번만 나갑니다.'
  );
}
