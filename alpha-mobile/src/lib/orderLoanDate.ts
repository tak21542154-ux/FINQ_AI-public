// 폰 「주문 > 매수」 탭의 **「대출일」 행** — 순수 판정
// (2026-09-05, 조각 ㋿¹⁹⁵′ᶜ³ᵇ — BACKLOG 가 「★먼저 재라★」 로 못박은 자리)
//
// ★고치기 전 소스(추측 0건)★
//   app/order.tsx  {side === 'buy' && (<Row label="대출일"><View style={styles.drop} /></Row>)}
// 안이 **완전히 비어 있고** `onPress` 도 없다. 라벨만 있고 값도, 고를 것도 없는 칸이
// 매수 화면에 서 있었다. HTS 에서 이 자리는 신용융자 상환 대상 대출건을 고르는 칸이다.
//
// ★BACKLOG 가 「이 앱·백엔드에 신용/대출 주문 갈래가 **있는지부터** 세라」 한 것을 셌다★
// (2026-09-05 실측 — 전송 경로를 끝까지 따라갔다)
//   · 폰 전송: `app/order.tsx` → `api.placeInstanceOrder(id, { side, symbol, quantity,
//     price, order_type })` — **신용·대출 칸이 0개다.**
//   · 백엔드 라우트: `alpha-backend/app/api/routes/instances.py:440`
//     `POST /api/instances/{id}/order` 는 `side·symbol·quantity·price·order_type` 만
//     읽는다. `grep credit|loan|신용|대출` → **0곳.**
//   · 어댑터 호출: 같은 파일 `:522` `result = await fn(symbol, int(qty), price, order_type)`
//     — **위치인자 넷뿐**이다. 한국투자 어댑터의 시그니처는
//     `hantu_broker.py:328 async def buy(self, code, qty, price, order_type="지정가",
//     credit: bool = False)` 이므로 `credit` 은 **기본값 False 로 남는다** = 현금 매수.
//     (`:330` 「현금/신용 매수. credit=True 면 신용융자 매수」)
//   · ★신용융자가 이 앱에 **없는 것은 아니다**★ 다만 이 폼이 아니다 —
//     `app/scheduled-new.tsx:1470` 「신용융자 매수 (레버리지)」 스위치 → `use_credit` →
//     `scheduled_strategies.use_credit`(`models.py:573`) → 엔진이
//     `credit=bool(...use_credit)` 로 어댑터에 넘긴다
//     (`app/engine/scheduled_strategy_engine.py:1583,2133,2418`).
//     즉 **예약 매매 등록에만** 있고, 이 즉시주문 폼에는 없다.
//
// 결론: 이 폼이 내는 매수는 **전부 현금 매수**다. 상환할 대출건이 없으니 고를 대출일도
// 없다. 그러면 「대출일」 칸은 **채워질 수 없는 칸**이다.
//
// ★그래서 무엇을 하는가 — 지우지 않고 **말하게** 한다★ 이 코드베이스가 [정정]·[가]·[원]
// 에 이미 쓴 방식이다(조각 ㋿¹⁹⁵′ᵇ·㋿¹⁹⁵′ᶜ³). 지워 버리면 HTS 를 쓰던 고객은 「내 신용
// 매수 칸이 어디 갔나」를 화면 밖에서 찾게 되고, 빈 상자로 두면 **값을 못 읽은 것인지
// 원래 없는 것인지** 구분되지 않는다(§178 — 이 파일이 그 둘을 가른다).
//   1) 빈 상자를 **글자**로 내린다 — 고를 것이 없으면 드롭다운처럼 보이면 안 된다
//      ([원]을 `styles.numUnit` 글자로 내린 것과 같은 규칙).
//   2) 누르면 **왜 비어 있는지**와 **신용융자가 이 앱 어디에 있는지**를 말한다.
//      길을 안내할 뿐 권하지 않는다 — 레버리지 경고는 그 화면이 이미 갖고 있다
//      (`scheduled-new.tsx:1471`).
//
// ★이 파일은 주문 전송에 한 글자도 끼어들지 않는다★ 여기서 나오는 것은 행의 글자와
// 안내 문구뿐이다. `quantity`·`price`·`credit` 을 만들거나 바꾸지 않는다.

/** 주문 화면의 탭. `app/order.tsx` 의 `Side` 와 같은 값이다. */
export type LoanDateSide = 'buy' | 'sell' | 'modify';

/**
 * 이 폼이 **실제로 신용/대출 주문을 내는가**. 위 실측의 결론이다 —
 * 전송 몸통·라우트·어댑터 호출 어디에도 신용 인자가 실리지 않는다.
 */
export const LOAN_ORDER_SENT = false;

/** 「대출일」 행에 찍히는 값. 빈 상자가 아니라 글자다. */
export const LOAN_DATE_VALUE_TEXT = '해당 없음';

/** 왜 비어 있는가 + 신용융자는 이 앱 어디에 있는가. */
export const LOAN_DATE_NOTE =
  '이 폼에서 낸 매수는 신용융자 없이 현금으로 나갑니다. ' +
  '상환할 대출건이 없어 고를 대출일도 없습니다. ' +
  '신용융자 매수는 이 앱에서 예약 매매 등록에만 있습니다.';

/**
 * 「대출일」 행을 보여야 하는 탭인가.
 *
 * 매수 탭에만 둔다 — 고치기 전과 **같은 조건**이다(`side === 'buy'`). 이 회차는 행이
 * 어디 서는지를 옮기지 않았다. 매도·정정취소 탭에는 원래 없었고, 없던 자리에 새 줄을
 * 만드는 것은 눈으로 못 보는 회차가 낼 픽셀 위험이다.
 */
export function loanDateVisible(side: LoanDateSide): boolean {
  return side === 'buy';
}

export type LoanDatePressResult = {
  /** 고른 대출일이 실제로 바뀌는가. 늘 `false` — 고를 것이 하나도 없다. */
  changed: boolean;
  /** 남길 말. 고를 것이 없는 칸을 눌렀으니 왜 없는지 말한다. */
  note: string;
};

/**
 * 「대출일」 칸을 눌렀을 때 무엇이 바뀌고 무엇을 말해야 하는가.
 *
 * ★§178 — 고른 척하지 않는다★ 대출일을 고르게 해 놓고 전송에 안 실으면, 고객은 신용
 * 매수를 낸 줄 알고 현금 매수를 낸다. 결제일에야 어긋난 것을 안다.
 */
export function pressLoanDate(): LoanDatePressResult {
  return { changed: LOAN_ORDER_SENT, note: LOAN_DATE_NOTE };
}
