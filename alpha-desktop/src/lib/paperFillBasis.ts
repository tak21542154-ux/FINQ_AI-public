/**
 * paperFillBasis — 내장 모의투자 **「체결 내역」 한 줄이 무엇을 근거로 체결됐는지** (순수)
 *
 * ★왜 있나 — BACKLOG ⓡ-1ᵇ¹ᵇ‴ᵃ¹ᵃ¹★
 * 직전 회차들이 「걸어 둔 지정가」를 PC·폰이 같은 말을 하게 만들었고, 남은 조각이
 * **체결된 뒤의 목록**이었다 — 체결 내역이 어느 값을, 무엇을 근거로 적는지는
 * 이 계열이 한 번도 센 적이 없었다. 세어 보니:
 *
 *   · 값 자체는 정직했다 — `paper_account._record():1220` 이 적는 `price` 는
 *     고객이 넣은 지정가가 아니라 **실제로 체결된 평균가**(`FillResult.avg_price`)다.
 *     체결가는 호가 레벨(`paper_fill.py:258` `Fill(price=lv.price)`)에서 온다.
 *   · 그런데 같은 줄에 함께 적히는 **`delayed`(지연 시세로 체결했는가)** 는
 *     `_record():1224` 가 저장하고 `GET /api/paper/trades` 가 그대로 내려보내는데
 *     (`paper_trading.py:151` — "감추지 않는다"), **화면이 버리고 있었다.**
 *     체결 내역이 보던 것은 `fill_model === 'last_price'` 하나뿐이었다.
 *
 * ★그래서 고객에게 무슨 일이 일어났나★
 *   · 주문을 손으로 낸 직후에는 결과 문구가 「… · 지연 시세」라고 말해 준다
 *     (`PaperTradingPanel.fillModelLabel()`). 그 문구는 다음 주문에 덮인다.
 *   · **예약(대기) 주문이 나중에 체결되면 그 문구 자체가 없다** — 스케줄러가
 *     체결시키므로(`paper_account.fill_pending()`) 고객이 그 체결을 만나는 곳은
 *     체결 내역 목록 **한 곳뿐**이다. 거기서 지연 여부를 지웠으니, 지연된 값으로
 *     체결된 건과 실시간 호가로 체결된 건이 화면에서 **구분되지 않았다.**
 *   · 이건 가정이 아니다 — 운영에 KIS 시세 키가 없으면 국내주식 시세가 실제로
 *     지연으로 온다(`fdr_daily`). 같은 화면 위쪽 시세 줄은 이미 「지연」 배지를
 *     띄우고 있는데(`PaperTradingPanel.tsx:618`) 아래 체결 내역만 입을 다물었다.
 *
 * ★서버가 말한 것만 말한다(§178)★ `delayed` 가 없는(옛) 기록은 **모르는 것**이므로
 * 아무 표시도 하지 않는다. "실시간이었습니다" 라고 대신 말해 주지 않는다.
 * ★값은 한 글자도 바꾸지 않는다★ 체결가·수량은 서버가 준 그대로 그린다.
 */

/** 체결 한 건 중 **근거에 해당하는 칸만**. `PaperTrade`·`PaperOrderResult` 둘 다 맞는다. */
export interface FillBasisSource {
  /** 'order_book' = 실호가 소진 체결 · 'last_price' = 호가 미연동, 현재가 체결 */
  fill_model?: string | null
  /** 체결 판정에 쓴 시세가 지연 시세였는가. 서버가 안 주면 `undefined` = 모름. */
  delayed?: boolean | null
}

export interface FillBasisNote {
  /** 체결 한 줄 끝에 붙는 표시 */
  mark: string
  /** 마우스를 올렸을 때의 설명 */
  title: string
  /** 목록 아래 각주 */
  footnote: string
  applies: (t: FillBasisSource) => boolean
}

/**
 * 표시는 **적은 순서 그대로** 붙는다(둘 다 해당하면 `*†`).
 * ★`*` 문구는 종전과 한 글자도 다르지 않다★ 이미 화면에 있던 각주라 바꾸면
 * 같은 사실을 어제와 다르게 말하게 된다.
 */
export const FILL_BASIS_NOTES: readonly FillBasisNote[] = [
  {
    mark: '*',
    title: '실시간 호가가 연동되지 않아 현재가로 체결',
    footnote: '* 호가 미연동 — 현재가 기준 체결',
    applies: (t) => t.fill_model === 'last_price',
  },
  {
    mark: '†',
    title: '지연된 시세로 체결 — 실시간 값이 아닙니다',
    footnote: '† 지연 시세 기준 체결 — 실시간 값이 아닙니다',
    applies: (t) => t.delayed === true,
  },
]

/** 체결 한 줄 끝에 붙일 표시. 해당 없으면 빈 문자열이다(빈 칸을 만들지 않는다). */
export function fillBasisMarks(t: FillBasisSource): string {
  return FILL_BASIS_NOTES.filter((n) => n.applies(t)).map((n) => n.mark).join('')
}

/** 그 표시의 설명. 둘이면 ` · ` 로 잇는다. 해당 없으면 빈 문자열. */
export function fillBasisTitle(t: FillBasisSource): string {
  return FILL_BASIS_NOTES.filter((n) => n.applies(t)).map((n) => n.title).join(' · ')
}

/**
 * 목록 아래에 달 각주들. **실제로 쓰인 표시만** 낸다 —
 * 아무 줄에도 안 붙은 표시를 설명하면 없는 일을 있는 것처럼 말하게 된다.
 */
export function fillBasisFootnotes(list: readonly FillBasisSource[]): string[] {
  return FILL_BASIS_NOTES.filter((n) => list.some((t) => n.applies(t))).map((n) => n.footnote)
}
