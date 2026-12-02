/**
 * 전략마켓 상세의 «종가매도(`sell_at_close`)» 행 — 폰 (2026-09-26)
 *
 * ★시각은 오는데 두 기기 다 «몇 시» 를 말하지 않았다★ 백엔드는 2026-09-26
 * (`ccb05b233`)부터 `close_time_kst` 를 게시본에 담는다. 그런데 상세를 그리는
 * 두 곳이 **둘 다** 고정 문구 한 줄이었다 ::
 *     PC `TemplateDetailModal.strategyRows`  `종가매도  사용 (장 마감 시 청산)`
 *     폰 `marketplace.strategyRows`          (같은 한 줄)
 * 즉 **NXT 20:00 에 청산하는 전략과 KRX 15:20 에 청산하는 전략이 상세에서
 * 한 글자도 다르지 않았다.** 밤 8시까지 들고 가는 전략인 줄 모르고 복제한
 * 고객은 「마감에 턴다」는 말만 듣고 4시간 40분을 더 들고 있었다.
 *
 * 근거(코드 실측 · `scheduled_strategy_engine.py`):
 *  - 발동: `sell_at_close and asset_class == "stock" and _is_past_close_kst(...)`
 *    (:4451) — 지금 KST 가 `close_time_kst` **이후**이고 오늘이 개장일이면 그
 *    폴링에서 `exit_reason="close_time"` 으로 **시장가 전량 청산**한다.
 *    종가매수처럼 +15분 창이 없다 — 이후 첫 평가에서 판다.
 *  - 보유 중일 때만 본다: 이 분기는 `status == "entered"` 안에 있다(:4411).
 *    안 사 둔 날은 아무 일도 없다.
 *  - 휴장일·주말에는 팔지 않는다: `_is_past_close_kst` 가 `_kr_closed_reason`
 *    으로 먼저 걸러 False 를 돌려주고(:2567~), 카드에는 「휴장(…) — 종가매도는
 *    다음 개장일 HH:MM 에 실행됩니다」가 남는다(:4420~).
 *  - 국내주식 전용이다. ★백엔드는 자산군을 보지 않고 저장한다★ 그래서 코인
 *    전략에도 `true` 가 담겨 올 수 있고, 그때 엔진은 이 값을 **무시한다**.
 *  - 종가매수와 함께 켤 수 없다(서버가 400) — 두 행이 같이 서는 길은 없다.
 *  - 진입 조건은 그대로 평가된다 — 종가매수와 달리 이 갈래는 «진입» 행을
 *    거짓으로 만들지 않는다. 그래서 여기엔 그 경고를 적지 않는다.
 *
 * ★게시본에 `venue` 는 없다★ `STRATEGY_SETTING_FIELDS`(marketplace.py:64~)에
 * 자산군·심볼·마감시각은 있어도 venue 는 없다. 그래서 이 행은 **몇 시인가**만
 * 말하고 어느 거래소인가는 단정하지 않는다(§178).
 *
 * ★이 파일은 PC(`alpha-desktop/src/lib/marketplaceSellAtCloseRow.ts`)의 짝이다★
 * 갈라지면 같은 템플릿을 PC 와 폰으로 본 고객이 **다른 청산 시각**을 읽는다 —
 * `scripts/check_qty_text_parity.py` 가 판정 함수를 대조한다.
 * ★금액·수익을 한 글자도 말하지 않는다★ 언제 무엇이 도는가만 적는다.
 */

/** 마감 시각 없이 복제·등록하면 서버가 넣는 값(`models.py:600` 컬럼 기본값). */
export const SELL_AT_CLOSE_ROW_REGISTERED_DEFAULT = '15:20';

/** 서버가 받는 마감 시각의 모양 — 종가매수 짝 모듈의 것과 같은 패턴이다. */
export const SELL_AT_CLOSE_ROW_TIME_PATTERN = /^([01]?[0-9]|2[0-3]):[0-5][0-9]$/;

/**
 * ★이 행이 적는 청산 시각도 ⟪저장된 그대로⟫ 다 — 그 날 실제 마감을 보지 않는다★
 *
 * 엔진의 종가청산 발동은 **시각만** 본다 — `_is_past_close_kst`(engine:2834) →
 * `_past_close_time_only(close_time_kst)`(`:2806`) 가 `HH:MM` 을 그대로 쪼개
 * 지금 시각과 견주고, 그 앞의 `_kr_closed_reason()`(`:2775`) 은 **주말·휴장일만**
 * 거른다. 그 파일이 그 날만 다른 시간표(`services/market_holidays.special_hours`)를
 * 부르는 자리는 ★0곳★ 이다(2026-10-09 소스로 셌다 · 시험이 그 0 을 센다).
 *
 * 그래서 **정규장 마감이 평소와 다른 거래일**에는 이 행이 적은 시각이 ⟪마감⟫ 이
 * 아니다 — 그 날 마감이 평소보다 늦으면 장 한가운데에서 보유분 전량이 시장가로
 * 나간다. 휴장일은 이미 `runs` 꼬리가 말하고 있으므로, 여기서 말하는 것은
 * **열려 있지만 시간표가 다른 날**이다.
 *
 * ★내 전략 목록 쪽(`sellAtCloseSaved`)과 한 글자도 다르지 않다★ 같은 사실을 두 말로
 * 하면 상담이 갈라진다 — 시험이 두 상수를 맞댄다. 이 문장은 ⟪저장된 시각이 바뀌지
 * 않는다⟫ 만 말해 시제가 없다(행의 시제는 앞 문장들이 이미 지었다).
 * ★상수는 자리마다 둔다★ 한쪽 문구를 고칠 때 다른 쪽이 말없이 따라 바뀌면 안 된다.
 *
 * ★달력을 화면이 베끼지 않는다(§178)★ 어느 날이 그 날인지는 달력을 가진 백엔드만
 * 안다 — 여기 베끼면 해가 바뀔 때 낡는다. 이 문장에는 숫자가 ★0개★ 다.
 */
export const SELL_AT_CLOSE_ROW_FIXED_TIME_NOTE =
  '정규장 마감이 평소와 다른 날에도 이 시각은 그대로입니다 — 그 날 실제 마감에 맞춰 바뀌지 않습니다.';

export type SellAtCloseRowKind =
  /** 할 말이 없다 — 꺼졌거나, 옛 게시본에 칸 자체가 없다(`undefined`). */
  | 'silent'
  /** 켜져 있지만 게시본에 자산군이 없어 도는지 못 가른다. */
  | 'unknown'
  /** 담겨 있으나 국내주식이 아니라 엔진이 무시한다 — 밤새 들고 간다. */
  | 'ignored'
  /** 돈다 — 몇 시에 파는지를 시각으로 적는다. */
  | 'runs';

export interface SellAtCloseRowInput {
  /** `payload.sell_at_close`. 옛 게시본은 이 칸이 없다(`undefined`) — 침묵한다. */
  sellAtClose?: boolean | null;
  /** `payload.asset_class`. 종가매도는 `'stock'` 에서만 돈다. */
  assetClass?: string | null;
  /** `payload.close_time_kst`. 이 시각 이후 첫 평가에서 판다. */
  closeTimeKst?: string | null;
  /**
   * `payload.use_market_exit`. ★종가청산도 이 값을 탄다★ 발동하면
   * `_execute_exit` 로 가고(`scheduled_strategy_engine.py:4770`) 그 함수가
   * `"market" if strategy.use_market_exit else "limit"` 로 주문 종류를
   * 가른다(`:2582`) ⇒ 끈 전략은 마감에 ★시장가가 아니라 지정가★ 로 나간다.
   * 모르는 회(`undefined` · 옛 게시본)는 종전 글자 그대로 둔다(§178 —
   * 서버 기본값이 `True` 라는 사실로 단정하는 것은 `marketExitRowVerdict`
   * 가 하지 않는 일이고, 이 행도 하지 않는다).
   */
  useMarketExit?: boolean | null;
}

export interface SellAtCloseRowVerdict {
  kind: SellAtCloseRowKind;
  /** 행의 값 칸. 할 말이 없으면 `null`(행 자체를 세우지 않는다). */
  value: string | null;
  /** 행 바로 밑 고지. 할 말이 없으면 `null`. */
  note: string | null;
}

export function sellAtCloseRowVerdict(s: SellAtCloseRowInput): SellAtCloseRowVerdict {
  // ★모르는 것을 켜졌다고 말하지 않는다★ 옛 게시본에는 이 칸이 아예 없다
  // (`undefined`) — 꺼졌다고도 켜졌다고도 단정하지 않고 침묵한다(§178).
  if (s.sellAtClose !== true) return { kind: 'silent', value: null, note: null };
  const ac = typeof s.assetClass === 'string' ? s.assetClass.trim() : '';
  const t = typeof s.closeTimeKst === 'string' ? s.closeTimeKst.trim() : '';
  const known = !!t && SELL_AT_CLOSE_ROW_TIME_PATTERN.test(t);
  // ★「시장가 청산」 을 못박지 않는다★ 끈 전략은 지정가로 나간다 — 같은 표의
  // «청산 주문» 행(`marketExitRowVerdict`)과 한 글자도 어긋나면 안 된다.
  const how = s.useMarketExit === false ? '지정가' : '시장가';
  const atPart = known ? `${t} 이후` : '장 마감 시각 이후';
  if (!ac) {
    return {
      kind: 'unknown',
      value: `사용 (${atPart} ${how} 청산)`,
      note: `종가매도가 담겨 있습니다 — 보유 중이면 ${atPart} 첫 평가에서 전량 ${how}로 팝니다. 다만 이 게시본에는 자산군이 없어 실제로 도는지 가릴 수 없습니다 — 종가매도는 국내주식에서만 돕니다.`,
    };
  }
  if (ac !== 'stock') {
    return {
      kind: 'ignored',
      value: '담겨 있으나 국내주식이 아니라 돌지 않음',
      note: '이 전략에는 종가매도가 담겨 있지만 국내주식이 아니라 엔진이 무시합니다 — 마감에 청산하지 않고 익절·손절 조건까지 들고 갑니다. 복제해도 같습니다.',
    };
  }
  // ★여기서 시각을 적는 것이 이 행의 전부다★ 「장 마감 시 청산」 한 줄로는
  // NXT 20:00 과 KRX 15:20 이 구별되지 않는다 — 4시간 40분 차이다.
  const unknownPart = known
    ? ''
    : ` 이 게시본에는 마감 시각이 없어 몇 시인지 가릴 수 없습니다 — 복제하면 ${SELL_AT_CLOSE_ROW_REGISTERED_DEFAULT} 으로 등록됩니다.`;
  return {
    kind: 'runs',
    value: `사용 (${atPart} ${how} 청산)`,
    note: `보유 중이면 ${atPart} 첫 평가에서 전량 ${how}로 팝니다 — 익절·손절에 닿지 않아도 팝니다. 휴장일에는 팔지 않고 다음 개장일 같은 시각에 실행됩니다. 그날 사지 않았으면 아무 일도 일어나지 않습니다.${unknownPart} ${SELL_AT_CLOSE_ROW_FIXED_TIME_NOTE}`,
  };
}

/** 상세에 종가매도 행을 세워야 하는가. */
export function sellAtCloseRowApplies(s: SellAtCloseRowInput): boolean {
  return sellAtCloseRowVerdict(s).kind !== 'silent';
}

/** 행의 값 칸. 세울 것이 없으면 `null`. */
export function sellAtCloseRowValue(s: SellAtCloseRowInput): string | null {
  return sellAtCloseRowVerdict(s).value;
}

/** 행 바로 밑 고지. 할 말이 없으면 `null`. */
export function sellAtCloseRowNote(s: SellAtCloseRowInput): string | null {
  return sellAtCloseRowVerdict(s).note;
}
