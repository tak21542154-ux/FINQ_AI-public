/**
 * 전략마켓 상세의 «청산 주문(`use_market_exit`)» 행 — 폰 (2026-10-14)
 *
 * ★고치기 전에 있던 것(소스로 셌다 · 추측 0건)★
 * 게시본은 이 칸을 **싣고 온다** — `app/api/routes/marketplace.py`
 * `STRATEGY_SETTING_FIELDS:73` 의 `use_market_exit` 이고, 복제하면 그 값까지
 * 함께 등록된다. 그런데 설정 표를 그리는 두 곳에서 `use_market_exit` grep 이
 * **각 0건**이었다(PC `TemplateDetailModal.tsx` · 폰 `src/lib/marketplace.ts`).
 * 익절·손절·절반매도·자동보유선 행은 전부 ⟪몇 %에서 파는가⟫ 만 적고
 * ⟪어떻게 파는가⟫ 는 한 글자도 없었다 ⇒ 같은 「+2% 익절」 이라도
 * **즉시 체결되는 전략**과 **안 채워질 수 있는 전략**이 표에서 구별되지 않았다.
 *
 * ★고객이 켤 수 있는 값이다(없는 어긋남이 아니다)★ 폰 등록 화면의
 * 「매도는 시장가 / 체결 우선 (권장). 끄면 마지막 가격 지정가」 스위치가
 * 이 칸을 그대로 보낸다(`alpha-mobile/app/scheduled-new.tsx:2075`·`:1275`) —
 * 끈 채로 등록한 전략을 공유하면 게시본에 `false` 가 담긴다.
 *
 * ★실엔진 — 자산군을 가리지 않는다★ 네 갈래가 **전부** 이 값으로 주문 종류를
 * 가른다(`app/engine/scheduled_strategy_engine.py`) ::
 *   국내·해외주식(`_STOCK_LIKE`) `broker.sell(..., "market" | "limit")`
 *   코인(`crypto`)            `sell_market` ↔ `sell_limit(현재가)`
 *   글로벌 현물·선물          `create_order(..., "market" | "limit")`
 * 그래서 코인·해외라고 빠지는 자산군은 ★0개★ 다(2026-10-14 에 셌다).
 *
 * ★지정가는 «그 시점의 조회가» 에 건다★ 네 자리 모두 한도가격이
 * `current_price` 다(`:2582`·`:3295`·`:3437`·`:3847`) — 그 호가를 지나쳐
 * 떨어지면 **체결되지 않고 보유가 남는다.** 시장가는 즉시 나간다.
 *
 * ★청산 전부에 걸린다★ 이 값을 읽는 네 자리는 전량청산(`_execute_exit` —
 * 익절·손절·트레일링·보유선·종가매도·유효기간 만료가 전부 여기로 온다) ·
 * 절반매도 · 자동보유선 계단 · 분할매도 조각이다. 매수(진입)는 이 값을
 * 보지 않는다 — 그래서 이 행은 ⟪청산⟫ 만 말한다.
 *
 * ★모르는 것을 말하지 않는다(§178)★ 칸이 없는 옛 게시본(`undefined`)에는
 * **한 글자도 적지 않는다** — 서버 기본값이 `True` 라는 사실(`models.py:572` ·
 * `scheduled_strategy.py:119`)로 「시장가다」 라고 단정하면, 그 기본값이 바뀌는
 * 날 화면이 거짓말을 한다. 행 자체를 세우지 않는다.
 *
 * ★이 파일은 PC(`alpha-desktop/src/lib/marketplaceMarketExitRow.ts`)의 짝이다★
 * 갈라지면 같은 템플릿을 PC 와 폰으로 본 고객이 **다른 청산 방식**을 읽는다 —
 * `scripts/check_qty_text_parity.py` 가 판정 함수를 대조한다.
 * ★금액·수익률을 한 글자도 말하지 않는다★ 어떻게 파는가만 적는다.
 */

export type MarketExitRowKind =
  /** 게시본에 칸 자체가 없다(옛 게시본) — 행을 세우지 않는다. */
  | 'absent'
  /** 시장가 청산 — 즉시 나간다(등록 화면이 권장하는 쪽). */
  | 'market'
  /** 지정가 청산 — 그 시점 조회가에 걸어 두므로 안 채워질 수 있다. */
  | 'limit';

export interface MarketExitRowInput {
  /** `payload.use_market_exit`. 옛 게시본에는 이 칸이 없다(`undefined`) — 침묵한다. */
  useMarketExit?: boolean | null;
}

export interface MarketExitRowVerdict {
  kind: MarketExitRowKind;
  /** 행의 값 칸. 세울 것이 없으면 `null`. */
  value: string | null;
  /** 행 바로 밑 고지. 할 말이 없으면 `null`. */
  note: string | null;
}

/**
 * 전략마켓 상세 «청산 주문» 행 — PC·폰 한 벌.
 *
 * ★`true`/`false` 둘 다 행을 세운다★ 「켠 것만 적는다」 는 형제 행(분할·반복·
 * 종가)의 규칙을 여기에 쓰면 안 된다 — 이것은 토글이 아니라 **둘 중 하나인 모드**라,
 * 침묵을 시장가로 읽을 길이 없다(옛 게시본의 침묵과 구별되지 않는다).
 */
export function marketExitRowVerdict(t: MarketExitRowInput): MarketExitRowVerdict {
  if (t.useMarketExit === true) {
    return { kind: 'market', value: '시장가 (체결 우선)', note: null };
  }
  if (t.useMarketExit === false) {
    return {
      kind: 'limit',
      value: '지정가 (체결되지 않을 수 있음)',
      note: '이 전략은 청산 주문을 시장가로 던지지 않고 그 시점의 조회가에 지정가로 걸어 둡니다 — 가격이 그 아래로 지나가면 체결되지 않고 보유가 그대로 남습니다. 익절·손절·트레일링·보유선·절반매도·자동보유선·분할매도·종가매도 청산이 모두 이 방식으로 나갑니다.',
    };
  }
  // 칸이 없는 옛 게시본 — 서버 기본값으로 단정하지 않는다(§178).
  return { kind: 'absent', value: null, note: null };
}

/** 상세에 청산 주문 행을 세워야 하는가. */
export function marketExitRowApplies(t: MarketExitRowInput): boolean {
  return marketExitRowVerdict(t).kind !== 'absent';
}
