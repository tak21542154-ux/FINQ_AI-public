// 「증권사가 **접수만** 했고 체결은 아직 확인 안 됐다」 — 진입 줄이 그 회를 어떻게 말할까.
//
// ★왜 있나(2026-10-07 · 조각 ᵈʳᵛ-ᶠⁱˡˡᶜᶠᵐᵈᵉᵗ · 소스로 세었다 · 추측 0건)★
// `GET /api/strategies/scheduled` 는 줄마다 `entry_fill_confirmed` 를 실어 보낸다.
// 서버 DTO 머리말이 그 칸을 이렇게 적어 두었다(`api/backend.ts` `entry_fill_confirmed`) ::
//   · `false` 면 증권사가 주문을 **접수(ack)** 한 것까지만 확인된 상태이고
//     `entry_fill_price` 는 **그 시점의 현재가를 가정한 값**이다
//   · 미확정은 **실패가 아니다** — 지정가가 아직 안 닿았을 뿐이다
//   · 화면에는 "접수됨(체결 확인 중)" 으로 **구분해 보여준다**
//   · 나중에 체결이 확인되면 서버가 진짜 체결가로 되쓰고 `true` 로 바뀐다
//
// ★그런데 그 칸을 읽는 화면이 하나뿐이었다★ 예약매매 패널
// (`ScheduledStrategyPanel.tsx`)만 갈라 적고, **전략 상세**(`StrategyPanel.tsx`)는
// `grep entry_fill_confirmed` ★0건★ 이라 판정이 `avgPrice > 0` 하나였다 —
// 접수만 된 회도 초록 ★「✓ 체결」★ 로 단정해 그렸다. 고객은 샀다고 믿고 그 가정
// 가격으로 평단·목표선·손절 예상가까지 읽는데, 지정가가 안 닿으면 **한 주도 안 산**
// 상태다. 나중에 서버가 진짜 체결가로 되쓰면 **말없이 숫자가 바뀐다**(§178).
//
// ★청산 쪽 잣대를 진입에 그대로 옮긴 것이 전부다★ `scheduledExitPending.ts` 가
// `exit_fill_confirmed === false` 를 같은 꼴로 읽는다. 새 어휘를 짓지 않는다 —
// 아래 글자는 예약매매 패널이 2026-09 부터 쓰고 있던 **그 글자 그대로**다.
//
// ★모를 때는 침묵한다★ `=== false` **만** 「접수됨」으로 읽는다. 구버전 서버가 이 칸을
// 안 주면(`undefined`) 종전 꼴 그대로 둔다 — 「0개」와 「모른다」를 가를 근거가 없다.

/** 체결이 확인된 회의 배지. */
export const ENTRY_FILL_CONFIRMED_BADGE = '✓ 체결'

/** 접수만 확인된 회의 배지 — **실패가 아니다**(지정가가 아직 안 닿음). */
export const ENTRY_FILL_PENDING_BADGE = '접수됨'

/** 접수만 확인된 회의 꼬리말 — 가격이 가정값임을 말한다. */
export const ENTRY_FILL_PENDING_HINT = '(체결 확인 중)'

/**
 * 진입 가격을 「@ 」로 단정해도 되는가, 「@ 약 」으로 적어야 하는가.
 * 접수만 된 회의 값은 그 시점 현재가를 가정한 값이라 **단정하면 안 된다**.
 */
export const ENTRY_FILL_CONFIRMED_AT = '@ '
export const ENTRY_FILL_PENDING_AT = '@ 약 '

/**
 * 「접수만 됐다」로 읽어야 하는 회인가.
 * @param entryFillConfirmed 서버가 준 `entry_fill_confirmed` 그대로.
 *   `undefined`(구버전 서버)·`true` 는 **false** 를 돌려 종전 꼴을 지킨다.
 */
export function entryFillPending(entryFillConfirmed?: boolean): boolean {
  return entryFillConfirmed === false
}

/**
 * 진입 배지 글자 — 확정이면 「✓ 체결」, 접수만이면 「접수됨」.
 * ★체결은 확인됐고 가격만 모르는 회도 「✓ 체결」 이다★ 그 회의 주식은 실제로 들어와
 * 있다(위 `entryFillPriceOnlyPending` 머리말의 갈래 셋) — 꼬리말이 「(체결가 확인 중)」
 * 으로 ⟪무엇이 미확정인지⟫ 를 따로 말한다.
 */
export function entryFillBadgeText(
  entryFillConfirmed?: boolean,
  entryFillSource?: string,
): string {
  return entryFillQtyPending(entryFillConfirmed, entryFillSource)
    ? ENTRY_FILL_PENDING_BADGE
    : ENTRY_FILL_CONFIRMED_BADGE
}

// ────────────────────────────────────────────────────────────────────────────
// 「접수됨」 은 ⟪아직 안 샀을 수 있다⟫ 로 읽힌다 — 그런데 **이미 산 것을 아는 회**가 있다
//
// ★왜 붙었나(2026-10-09 · 조각 ᵈʳᵛ-ᶠⁱˡˡˢʳᶜ · 소스로 세었다 · 추측 0건)★
// 위 한 벌은 `entry_fill_confirmed === false` 하나로 「접수됨 (체결 확인 중)」 을 적는다.
// 그 전제는 ⟪확정이 아니면 체결 사실도 모른다⟫ 였는데 **엔진에는 그렇지 않은 갈래가 셋**
// 있다. 서버는 그 갈림을 `entry_fill_source` 로 **진작부터 내려주고 있었다**
// (`routes/scheduled_strategy.py:299` · DTO `api/backend.ts:1837` 가 값까지 적어 두었다 —
//  `'assumed_ack' | 'broker' | 'balance' | 'reconcile' | 'paper'`) ·
// ★그 칸을 읽는 화면이 PC·폰 합쳐 0곳이었다★(`grep entry_fill_source` — 컴포넌트 0건).
//
// ★확정 못 한 것이 ⟪가격뿐⟫ 인 갈래 셋 — 전부 엔진 소스다★
//   ⑴ `balance` :: 당일체결 조회가 stale 할 때 **잔고 교차확인**으로 체결을 확정한다
//      (`scheduled_strategy_engine.py:1489`~`:1500` — `row.status = 'filled'` 로 적고
//       로그도 「잔고 교차확인으로 체결 확정」 이다). 그러고 `_sync_strategy_fill` 을
//      ★`fill_price=0.0`★ 으로 부른다 — 그 함수의 `price_known = fill_price > 0` 이
//      거짓이라 `entry_fill_confirmed` 는 **올라가지 않고** 출처만 남는다(`:933`·`:948`).
//   ⑵ `broker` :: 체결 폴링이 수량은 받고 **가격은 못 받은** 회(`fq > 0` · `fp <= 0`)도
//      `row.status = 'filled'` 로 적고 같은 함수를 `fill_price=fp(=0)` 으로 부른다
//      (`:1442`·`:1453`·`:1464`).
//   ⑶ `reconcile` :: 재기동 대사는 ★`status == 'filled'` 일 때만★ 그 함수를 부르고
//      (`:5022`~`:5024`) 가격은 `float(fill_price or 0)` 이라 0 일 수 있다.
//   ⟹ 셋 다 ⟪주식은 실제로 들어왔고, 모르는 것은 체결가 하나⟫ 다.
//      (`assumed_ack` 만 ⟪접수만 됐다⟫ 다 — `_fill_confirmation` 이 그 회에만 그 글자를
//       돌려준다(`:887`~`:912`) · `paper` 는 `true` 와만 같이 나와 이 갈래에 못 온다.)
//
// ★무엇이 거짓이었나★ 그 셋에서 화면은 「접수됨 (체결 확인 중)」 을 적었다 — 고객은
// ⟪아직 한 주도 안 샀다⟫ 로 읽는다. 그런데 포지션은 **살아 있고 손절선도 이미 돈다**.
//   · 안 샀다고 읽은 고객이 증권사 앱에서 손으로 한 번 더 사면 ★실자금 이중매수★ 다
//     (이 저장소가 가장 무겁게 보는 그 사고 — 폰 주문화면의 미체결 칸 주석이 같은 말을
//      적어 두었다: 「뭉치면 … 그대로 한 번 더 내면 실자금 이중주문이다」).
//   · 반대로 ⟪아직 진입 전⟫ 으로 보고 기다리는 고객은 **이미 열린 포지션**의 손절·
//     익절을 손대지 않는다.
//
// ★새 낱말은 한 개다★ 배지는 위 `ENTRY_FILL_CONFIRMED_BADGE`(「✓ 체결」) **그대로** 쓰고,
// 가격은 위 `ENTRY_FILL_PENDING_AT`(「@ 약 」) **그대로** 쓴다 — 바뀌는 것은 꼬리말
// 하나이고, 모르는 것을 **이름으로** 부른다(「체결」 → 「체결가」). 평단 고지도 같은 까닭에
// 「진입 체결가 확인 중」 으로 적는다 — 두 갈래 **모두** 미확정인 것은 가격이다.
//
// ★모르면 종전 그대로다(§178)★ 구버전 서버는 `entry_fill_source` 를 안 준다 —
// 그 회는 ⟪체결 사실을 아는지⟫ 를 가를 근거가 0개라 종전 「접수됨」 을 지킨다.

/** 확정 전인데도 ⟪체결 사실은 확인된⟫ 출처. 셋 다 `OrderExecution.status='filled'` 를 거친다. */
export const ENTRY_FILL_QTY_CONFIRMED_SOURCES = ['broker', 'balance', 'reconcile'] as const

/** 체결은 확인됐고 **가격만** 모르는 회의 꼬리말. 모르는 것을 이름으로 부른다. */
export const ENTRY_FILL_PRICE_ONLY_HINT = '(체결가 확인 중)'

/**
 * 「확정은 아직인데, **산 것은 안다**」 인 회인가.
 * `entry_fill_source` 를 안 주는 구버전 서버는 `false` — 종전 「접수됨」 을 지킨다.
 */
export function entryFillPriceOnlyPending(
  entryFillConfirmed?: boolean,
  entryFillSource?: string,
): boolean {
  if (!entryFillPending(entryFillConfirmed)) return false
  const src = (entryFillSource || '').trim()
  return (ENTRY_FILL_QTY_CONFIRMED_SOURCES as readonly string[]).includes(src)
}

/**
 * ⟪샀는지 자체를 모르는⟫ 회인가 — 회색·초록 점처럼 **「보유 중」으로 읽히는 그림**은
 * 이것으로 가른다. 체결은 알고 가격만 모르는 회는 **보유 중이 맞다**.
 */
export function entryFillQtyPending(
  entryFillConfirmed?: boolean,
  entryFillSource?: string,
): boolean {
  return entryFillPending(entryFillConfirmed)
    && !entryFillPriceOnlyPending(entryFillConfirmed, entryFillSource)
}

/**
 * 진입 줄의 꼬리말 — 접수만이면 「(체결 확인 중)」, 체결은 알고 가격만 모르면
 * 「(체결가 확인 중)」, 확정이면 빈 글자(줄을 안 그린다).
 */
export function entryFillHintText(
  entryFillConfirmed?: boolean,
  entryFillSource?: string,
): string {
  if (!entryFillPending(entryFillConfirmed)) return ''
  return entryFillPriceOnlyPending(entryFillConfirmed, entryFillSource)
    ? ENTRY_FILL_PRICE_ONLY_HINT
    : ENTRY_FILL_PENDING_HINT
}

/** 가격 앞에 붙는 글자 — 접수만이면 「약」을 끼운다. */
export function entryFillAtText(entryFillConfirmed?: boolean): string {
  return entryFillPending(entryFillConfirmed)
    ? ENTRY_FILL_PENDING_AT
    : ENTRY_FILL_CONFIRMED_AT
}

// ────────────────────────────────────────────────────────────────────────────
// 「평단」 칸 — 배지는 갈라 적는데 **같은 화면의 평단 칸**이 그 가정값을 단정했다
//
// ★왜 붙었나(2026-10-07 · 조각 ᵈʳᵛ-ᶠⁱˡˡᶜᶠᵐᵃᵛᵍ · 소스로 세었다 · 추측 0건)★
// 위 배지 한 벌로 네 화면이 「접수됨 (체결 확인 중)」 을 갈라 적게 됐는데,
// PC 두 화면은 그 아래에 **「평단」 칸을 따로 그린다** — 그 둘이 `entry_fill_confirmed`
// 를 **0건** 읽고 같은 값을 「평단」으로 단정해 찍었다
// (`StrategyRunList.tsx` 「전략」 목록 · `StrategyPanel.tsx` 전략 상세 · 상세는
//  `font-bold`). 배지를 읽고 「아직 확인 중」을 안 고객이 몇 줄 아래에서 같은 수를
// 굵게 다시 읽는 꼴이라, **한 화면이 한 값을 두 가지로** 말했다. 나중에 서버가
// 진짜 체결가로 되쓰면 그 수가 말없이 바뀐다(§178).
//
// ★새 낱말을 짓지 않는다★ 「약 」은 폰 카드(`alpha-mobile/app/(tabs)/scheduled.tsx`)
// 가 2026-09 부터 쓰고 있던 **그 글자**이고, 위 `ENTRY_FILL_PENDING_AT`(`@ 약 `)에서
// 「@ 」만 뺀 것이다. 「평단」 칸은 「@ 」를 안 쓰는 자리라 접두사만 따로 둔다.
//
// ★한 문장은 청산 쪽과 같은 꼴이다★ `scheduledExitPending.EXIT_PNL_UNCONFIRMED_NOTE`
// (「청산 체결 확인 중 — 확정되면 이 실현손익이 바뀔 수 있습니다.」)와 같은 틀로 적는다.
//
// ★값이 없는 회에는 침묵한다★ `scheduledPriceText(0)` 은 「—」 다 — 거기에 「약 」을
// 붙이면 「약 —」 이 된다. 그래서 가격이 **0보다 클 때만** 붙인다.

/** 「평단」처럼 「@ 」를 안 쓰는 칸이 가정값 앞에 붙이는 글자. */
export const ENTRY_FILL_PENDING_PREFIX = '약 '

/** 「평단」 칸의 가정값에 붙일 한 문장. */
export const ENTRY_FILL_PENDING_AVG_NOTE =
  '진입 체결가 확인 중 — 확정되면 이 평단이 바뀔 수 있습니다.'

/** 「평단」 칸에 찍히려는 값이 «확정 전 가정값» 인가. */
export function entryFillAvgPending(opts: {
  entryFillConfirmed?: boolean
  entryFillPrice?: number | null
}): boolean {
  const price = opts.entryFillPrice
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return false
  return entryFillPending(opts.entryFillConfirmed)
}

/** 「평단」 값 앞에 붙일 글자 — 확정이거나 **모르는 회**에는 빈 글자(0픽셀). */
export function entryFillAvgPrefix(opts: {
  entryFillConfirmed?: boolean
  entryFillPrice?: number | null
}): string {
  return entryFillAvgPending(opts) ? ENTRY_FILL_PENDING_PREFIX : ''
}

/** 「평단」 칸에 붙일 고지. 확정이거나 **모르는 회**에는 `null`(아무 말도 안 한다). */
export function entryFillAvgNote(opts: {
  entryFillConfirmed?: boolean
  entryFillPrice?: number | null
}): string | null {
  return entryFillAvgPending(opts) ? ENTRY_FILL_PENDING_AVG_NOTE : null
}

// ────────────────────────────────────────────────────────────────────────────
// 평단은 「약」 을 붙이게 됐는데, **그 평단으로 곱해 만든 수들**은 확정 글씨로 섰다
//
// ★왜 붙었나(2026-10-07 · 조각 ᵈʳᵛ-ᶠⁱˡˡᶜᶠᵐᵈʳᵛ · 소스로 세었다 · 추측 0건)★
// 위 「평단」 칸 한 벌로 전략 상세의 평단이 「약 73,500원」 으로 흐려졌는데, **같은
// 상자 안에서** 그 평단을 곱하거나 뺀 수들이 흐리지 않은 채로 남았다
// (`StrategyPanel.tsx` 「보유 현황」 상자) ::
//   · 목표   `exitSavedTpPrice(avgPrice, …)`
//   · 손절 예상가 `avgPrice * (1 - stopPct/100)`
//   · 수익률 `((currentPrice - avgPrice) / avgPrice) * 100`
//   · 평가손익 `(currentPrice - avgPrice) * holdingQty`
// 평단이 바뀌면 **넷이 함께 바뀐다**. 손절 예상가를 믿고 현금을 그만큼만 남겨 둔
// 고객이, 체결가가 확정되는 순간 다른 선을 받는다(§178).
//
// ★왜 칸마다 「약 」 을 더 붙이지 않나★ 한 상자에 「약」 이 다섯이 되면 읽는 사람이
// 되레 무엇이 가정인지 잃는다. 그리고 그 둘(목표·손절 예상가)은 고정 300px 안의
// `justify-between` 한 줄에 나란히 서 있어, 접두사 두 개가 그 줄을 넘긴다
// (`StrategyPanel.tsx` 「보유 현황」 머리말의 실측). → **상자에 한 줄**로 말한다.
//
// ★한 문장은 이 파일의 평단 고지와 같은 틀이다★ 새 낱말 0글자 · 꾸미는 수를 세어
// 이름으로 부른다(「목표·손절 예상가·수익률·평가손익」 — 화면의 칸 이름 그대로).
//
// ★한 칸도 안 찍히는 회에는 침묵한다★ 넷이 전부 `—` 인 회(현재가 미수신 · 목표·손절
// 미설정)에 이 줄만 서면 **없는 수를 가리키는 경고**가 된다.

/** 확정 전 평단으로 **곱해 만든** 수들에 붙일 한 문장. */
export const ENTRY_FILL_PENDING_DERIVED_NOTE =
  '평단이 확정 전이라 목표·손절 예상가·수익률·평가손익이 함께 바뀔 수 있습니다.'

/**
 * 확정 전 평단으로 셈한 수들에 붙일 고지. 확정이거나 **모르는 회**(구버전 서버),
 * 또는 그 수가 **한 칸도 안 찍히는 회**에는 `null`(아무 말도 안 한다).
 * @param opts.derived 그 상자에 실제로 찍히려는 파생값들 — 숫자가 하나라도 있어야 말한다.
 */
export function entryFillDerivedNote(opts: {
  entryFillConfirmed?: boolean
  entryFillPrice?: number | null
  derived: ReadonlyArray<number | null | undefined>
}): string | null {
  if (!entryFillAvgPending(opts)) return null
  const anyShown = opts.derived.some((v) => typeof v === 'number' && Number.isFinite(v))
  return anyShown ? ENTRY_FILL_PENDING_DERIVED_NOTE : null
}

// ────────────────────────────────────────────────────────────────────────────
// 상자 **밖**의 「예상 손절가」 타일 — 큰 숫자와 「손실 ≈ 」 도 그 평단으로 셈한다
//
// ★왜 붙었나(2026-10-07 · 조각 ᵈʳᵛ-ᶠⁱˡˡᶜᶠᵐᵗⁱˡ · 소스+폭 실측 · 추측 0건)★
// 위 `ENTRY_FILL_PENDING_DERIVED_NOTE` 한 줄로 「보유 현황」 상자(`StrategyPanel.tsx`
// `:710`~`:851`)는 갈라 적게 됐는데, 그 상자 **밖**의 **별개 그리드**(`:1142`)에
//   · 큰 글씨 타일  `예상 손절가 = avgPrice * (1 - stopPct/100)`
//   · 그 꼬리말     `손실 ≈ (avgPrice - cutPrice) * holdingQty`
// 둘이 남아 있었다. 상자의 그 줄은 그 상자의 **마지막 자식**이라 여기까지 닿지 않는다.
// 고객은 ⟪위 줄은 위 상자 얘기고, 이 타일은 확정된 수⟫ 로 갈라 읽는다 — 그런데
// **손실 금액은 현금을 얼마 남겨 둘지를 정하는 수**라 더 세게 믿는다(§178).
//
// ★큰 숫자에 접두사를 못 붙인다 — 재서 알았다(`_measure_cutprefix.cjs` · 20케이스)★
// 타일은 `auto-fit minmax(8rem,1fr)` 이라 **기본 배율 100% 에서만 2열**이고 그때
// 안쪽 폭이 **117px** 다. `text-sm font-bold font-mono` 로 ::
//   · `1,375,000원` 103.4px → `약 1,375,000원` **130.0px = 넘친다**(이 파일 주석이
//     실측해 적어 둔 그 평단이다 — 드문 값이 아니다)
//   · 넘친 글자는 `gap-2`+옆 타일 패딩을 지나 **「투입금」 숫자 위로 겹친다** —
//     겹친 두 수는 **둘 다 거짓으로 읽힌다**(이 그리드가 2열을 포기한 그 사유).
//   · 115% 이상은 1열(246~257px)이라 접두사가 들어가지만, **기본 화면에서 깨지는
//     꼴을 큰 글씨에서만 멀쩡하게 둘 수는 없다**.
// ★꼬리말에는 든다 — 같은 실측★ `text-xxs` 로 `손실 ≈ 약 1,250만원` 97.6px ≤ 117px ·
// 20케이스 전부 든다. ⟹ **「약 」 은 꼬리말 한 줄에만** 끼우고(`ENTRY_FILL_PENDING_PREFIX`
// 그 한 벌 · 새 글자 0자), 큰 숫자는 **그리드 밖 전폭 한 줄**로 말한다.
//
// ★위 상자의 문장을 그대로 두 번 적지 않는다★ 같은 화면에 같은 문장이 둘이면 읽는
// 사람이 무엇을 가리키는지 잃는다. 이 줄은 **이 타일의 두 수**를 이름으로 부른다.
//
// ★`exited` 를 빼지 않는다 — 위 파생 줄과 다른 점이다★ 그 줄은 청산된 회에 침묵한다
// (그 회의 평가손익·수익률이 `realized_pnl`·`realized_pnl_pct` 로 바뀌어 **평단을 안
// 거치기** 때문이다). 이 타일의 두 수는 상태와 **무관하게 언제나** `avgPrice` 를
// 거친다 — 그러므로 청산된 회에도 같은 만큼 가정값이다.
//
// ★안 찍히는 회에는 침묵한다★ 손절·보유선 미설정(`cutPrice === null`)이면 그 타일은
// 「—」 다 — 거기에 이 줄이 서면 **없는 수를 가리키는 경고**가 된다. 0 도 같다 ::
// `scheduledPriceText` 는 `price <= 0` 을 「—」 로 찍는다(`api/backend.ts:4407`) —
// 손절 100% 로 저장된 회의 `cutPrice` 가 정확히 0 이다. 그 회의 꼬리말 「손실 ≈ 」 은
// 찍히지만 거기에는 **꼬리말의 「약 」** 이 이미 선다(그 가지는 이 판정과 무관하다).

/** 상자 밖 「예상 손절가」 타일의 두 수에 붙일 한 문장. */
export const ENTRY_FILL_PENDING_CUT_NOTE =
  '예상 손절가와 손실 금액도 확정 전 평단으로 셈한 값이라 평단이 확정되면 함께 바뀝니다.'

/**
 * 「예상 손절가」 타일에 붙일 고지. 확정이거나 **모르는 회**(구버전 서버), 또는
 * 그 타일이 **「—」 인 회**(손절·보유선 미설정 · `cutPrice <= 0`)에는 `null`.
 * @param opts.cutPrice 그 타일에 실제로 찍히려는 값 — 숫자여야 말한다.
 */
export function entryFillCutNote(opts: {
  entryFillConfirmed?: boolean
  entryFillPrice?: number | null
  cutPrice?: number | null
}): string | null {
  if (!entryFillAvgPending(opts)) return null
  const cut = opts.cutPrice
  if (typeof cut !== 'number' || !Number.isFinite(cut) || cut <= 0) return null
  return ENTRY_FILL_PENDING_CUT_NOTE
}
