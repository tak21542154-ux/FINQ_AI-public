/**
 * 전략마켓 상세의 «종가매수(`buy_at_close`)» 행 — 폰 (2026-09-26)
 *
 * ★값은 오는데 말하는 자리가 두 기기에 0곳이었다★ 백엔드가 종가매수를 게시본에
 * 담기 시작한 것은 2026-09-26(`ccb05b233` — `STRATEGY_SETTING_FIELDS` 에
 * `buy_at_close`·`close_time_kst` 추가)이다. 그런데 상세를 그리는 두 곳
 * (PC `TemplateDetailModal.strategyRows` · 이 파일 옆 `marketplace.strategyRows`)은
 * **둘 다** `sell_at_close` 만 봤다 — 종가매수만 켜진 전략은 두 기기에서 진입 규칙이
 * **빈 것처럼** 읽혔다.
 *
 * ★그것이 침묵보다 나쁜 이유 — 상세의 «진입» 행이 거짓이 된다(§178)★ 엔진의
 * 종가매수 분기는 진입을 실행한 뒤 곧바로 `return` 한다("종가매수 모드는 일반
 * 진입조건을 평가하지 않는다", `scheduled_strategy_engine.py:4176~` ·
 * `_entry_ot = "market" if buy_at_close else "limit"`). 즉 상세에 `진입 RSI 30 이하`
 * 가 서 있어도 그 조건은 **한 번도 평가되지 않는다** — 매일 마감 시각에 시장가로
 * 산다. 그 사실을 말하지 않으면 고객은 RSI 30 에서 사는 전략을 복제한 줄 안다.
 *
 * 근거(코드 실측):
 *  - 창: `_within_close_window(close_time_kst, 15)` — [마감시각, 마감시각+15분]
 *    안에서만 산다. 창 밖이면 대기한다.
 *  - 휴장일에는 사지 않고 다음 개장일 같은 시각에 실행된다.
 *  - 국내주식 전용: `strategy.asset_class == "stock"` 일 때만 이 분기를 탄다.
 *    ★백엔드는 자산군을 보지 않고 저장한다★ 그래서 코인 전략에 `true` 가 담겨
 *    올 수 있고, 그때 엔진은 이 값을 무시하고 진입 조건대로 돈다.
 *  - 종가매도와 함께 켤 수 없다(서버가 400) — 두 행이 같이 서는 길은 없다.
 *
 * ★이 파일은 PC(`alpha-desktop/src/lib/marketplaceBuyAtCloseRow.ts`)의 짝이다★
 * 갈라지면 같은 템플릿을 PC 와 폰으로 본 고객이 **어느 쪽이 참인지 알 길이 없다** —
 * `scripts/check_qty_text_parity.py` 가 판정 함수를 대조한다.
 * ★시제가 다른 사본과 합치지 않는다★ `buyAtCloseSaved.ts`(내 전략 목록 —
 * "이렇게 돌고 있습니다") · `buyAtCloseEntry.ts`(등록 폼 — "이렇게 등록됩니다") 와
 * 달리 여기는 **남의 게시본**("이 전략은 이렇게 돕니다")이다.
 * ★금액·수익을 한 글자도 말하지 않는다★ 언제 무엇이 도는가만 적는다.
 */

/** 종가매수 창 길이(분) — 엔진 `_within_close_window` 의 기본값. */
export const BUY_AT_CLOSE_ROW_WINDOW_MIN = 15;

/** 마감 시각 없이 복제·등록하면 서버가 넣는 값(`models.py:600` 컬럼 기본값). */
export const BUY_AT_CLOSE_ROW_REGISTERED_DEFAULT = '15:20';

/** 서버가 받는 마감 시각의 모양 — PC `closeTimeClone.ts` 의 것과 같은 패턴이다. */
export const BUY_AT_CLOSE_ROW_TIME_PATTERN = /^([01]?[0-9]|2[0-3]):[0-5][0-9]$/;

/**
 * ★이 행이 적는 시각도 ⟪저장된 그대로⟫ 다 — 그 날 실제 마감을 보지 않는다★
 *
 * 엔진의 종가매수 발동은 **시각만** 본다 — `_within_close_window` →
 * `_within_close_time_only(close_time_kst, 15)` 가 `HH:MM` 을 그대로 쪼개
 * [마감시각, 마감시각+15분] 을 만들고, 그 앞의 `_kr_closed_reason()` 은
 * **주말·휴장일만** 거른다(`app/engine/scheduled_strategy_engine.py:2842`·`:2823`).
 * 그 파일이 그 날만 다른 시간표(`services/market_holidays.special_hours`)를 부르는
 * 자리는 ★0곳★ 이다(2026-10-09 소스로 셌다 · 시험이 그 0 을 센다).
 *
 * 그래서 **정규장 마감이 평소와 다른 거래일**에는 이 행이 적은 15분 창이
 * ⟪마감 즈음⟫ 이 아니다 — 그 날 마감이 평소보다 늦으면 장 한가운데에서 시장가
 * 매수가 나간다. 휴장일은 이미 `runs` 꼬리가 말하고 있으므로, 여기서 말하는 것은
 * **열려 있지만 시간표가 다른 날**이다.
 *
 * ★내 전략 목록 쪽(`buyAtCloseSaved`)과 한 글자도 다르지 않다★ 같은 사실을 두 말로
 * 하면 상담이 갈라진다 — 시험이 두 상수를 맞댄다. 이 문장은 ⟪저장된 시각이 바뀌지
 * 않는다⟫ 만 말해 시제가 없다(행의 시제는 앞 문장들이 이미 지었다).
 * ★상수는 자리마다 둔다★ 한쪽 문구를 고칠 때 다른 쪽이 말없이 따라 바뀌면 안 된다.
 *
 * ★달력을 화면이 베끼지 않는다(§178)★ 어느 날이 그 날인지는 달력을 가진 백엔드만
 * 안다 — 여기 베끼면 해가 바뀔 때 낡는다. 이 문장에는 숫자가 ★0개★ 다.
 */
export const BUY_AT_CLOSE_ROW_FIXED_TIME_NOTE =
  '정규장 마감이 평소와 다른 날에도 이 시각은 그대로입니다 — 그 날 실제 마감에 맞춰 바뀌지 않습니다.';

export type BuyAtCloseRowKind =
  /** 할 말이 없다 — 꺼졌거나, 옛 게시본에 칸 자체가 없다(`undefined`). */
  | 'silent'
  /** 켜져 있지만 게시본에 자산군이 없어 도는지 못 가른다. */
  | 'unknown'
  /** 담겨 있으나 국내주식이 아니라 엔진이 무시한다 — 진입 조건대로 돈다. */
  | 'ignored'
  /** 돈다 — 진입 조건이 평가되지 않는다는 사실을 말해 준다. */
  | 'runs';

export interface BuyAtCloseRowInput {
  /** `payload.buy_at_close`. 옛 게시본은 이 칸이 없다(`undefined`) — 침묵한다. */
  buyAtClose?: boolean | null;
  /** `payload.asset_class`. 종가매수는 `'stock'` 에서만 돈다. */
  assetClass?: string | null;
  /** `payload.close_time_kst`. 이 시각부터 15분 안에 산다. */
  closeTimeKst?: string | null;
  /** 상세의 «진입» 행에 이미 찍힌 라벨 — 무엇이 무시되는지 이름으로 적는다. */
  entryLabel?: string | null;
}

export interface BuyAtCloseRowVerdict {
  kind: BuyAtCloseRowKind;
  /** 행의 값 칸. 할 말이 없으면 `null`(행 자체를 세우지 않는다). */
  value: string | null;
  /** 행 바로 밑 고지. 할 말이 없으면 `null`. */
  note: string | null;
}

export function buyAtCloseRowVerdict(s: BuyAtCloseRowInput): BuyAtCloseRowVerdict {
  // ★모르는 것을 켜졌다고 말하지 않는다★ 2026-09-26 이전 게시본에는 이 칸이
  // 아예 없다(`undefined`) — 꺼졌다고도 켜졌다고도 단정하지 않고 침묵한다(§178).
  if (s.buyAtClose !== true) return { kind: 'silent', value: null, note: null };
  const ac = typeof s.assetClass === 'string' ? s.assetClass.trim() : '';
  const cond = typeof s.entryLabel === 'string' ? s.entryLabel.trim() : '';
  const condPart = cond ? `위 «진입» 행('${cond}')과 진입 가격은` : '위 «진입» 행의 조건과 진입 가격은';
  if (!ac) {
    return {
      kind: 'unknown',
      value: '사용 (장 마감 시각에 시장가 매수)',
      note: `종가매수가 담겨 있습니다 — 도는 동안 ${condPart} 평가되지 않고 장 마감 시각 창 안에서 시장가로 삽니다. 다만 이 게시본에는 자산군이 없어 실제로 도는지 가릴 수 없습니다 — 종가매수는 국내주식에서만 돕니다.`,
    };
  }
  if (ac !== 'stock') {
    return {
      kind: 'ignored',
      value: '담겨 있으나 국내주식이 아니라 돌지 않음',
      note: '이 전략에는 종가매수가 담겨 있지만 국내주식이 아니라 엔진이 무시합니다 — 위 «진입» 행의 조건대로 돕니다. 복제해도 같습니다.',
    };
  }
  const t = typeof s.closeTimeKst === 'string' ? s.closeTimeKst.trim() : '';
  const known = !!t && BUY_AT_CLOSE_ROW_TIME_PATTERN.test(t);
  const atPart = known ? `${t} 부터 ${BUY_AT_CLOSE_ROW_WINDOW_MIN}분 안에` : `장 마감 시각부터 ${BUY_AT_CLOSE_ROW_WINDOW_MIN}분 안에`;
  const unknownPart = known ? '' : ` 이 게시본에는 마감 시각이 없어 몇 시인지 가릴 수 없습니다 — 복제하면 ${BUY_AT_CLOSE_ROW_REGISTERED_DEFAULT} 으로 등록됩니다.`;
  return {
    kind: 'runs',
    value: `사용 (${atPart} 시장가 매수)`,
    note: `종가매수로 돕니다 — ${condPart} 평가되지 않습니다. ${atPart} 시장가로 삽니다. 휴장일에는 사지 않고 다음 개장일 같은 시각에 실행됩니다.${unknownPart} ${BUY_AT_CLOSE_ROW_FIXED_TIME_NOTE}`,
  };
}

/** 상세에 종가매수 행을 세워야 하는가. */
export function buyAtCloseRowApplies(s: BuyAtCloseRowInput): boolean {
  return buyAtCloseRowVerdict(s).kind !== 'silent';
}

/** 행의 값 칸. 세울 것이 없으면 `null`. */
export function buyAtCloseRowValue(s: BuyAtCloseRowInput): string | null {
  return buyAtCloseRowVerdict(s).value;
}

/** 행 바로 밑 고지. 할 말이 없으면 `null`. */
export function buyAtCloseRowNote(s: BuyAtCloseRowInput): string | null {
  return buyAtCloseRowVerdict(s).note;
}
