/**
 * 「이 전략은 **어떻게** 파는가」 — 돌고 있는 전략의 «청산 주문(`use_market_exit`)»
 * 을 전략 상세에서 읽는 한 줄 (2026-10-15 · 조각 ᵈʳᵛ-ᵉˣᵗᵒʳᵈᵈᵉᵗ)
 *
 * ★없던 사실이 아니다 — 등록한 뒤 그 값을 읽는 자리가 0곳이었다(소스로 셌다 · 추측 0건)★
 * ⑴ ★엔진의 문(gate)이다★ 청산 네 자리가 **전부** 이 값으로 주문 종류를 가른다
 *   (`app/engine/scheduled_strategy_engine.py:2582`·`:3295`·`:3437`·`:3847` —
 *   `"market" if strategy.use_market_exit else "limit"`). 지정가 쪽은 한도가격이
 *   그 시점의 `current_price` 라, 가격이 그 아래로 지나가면 **체결되지 않고 보유가
 *   그대로 남는다.** 시장가는 즉시 나간다.
 * ⑵ ★조회 응답은 진작부터 싣는다★ `routes/scheduled_strategy.py:247`
 *   (`"use_market_exit": s.use_market_exit`) · DTO `backend.ts:1905`.
 * ⑶ ★그런데 전략을 그리는 PC 화면 셋에서 `use_market_exit` grep 이 각 0건이었다★
 *   `StrategyPanel`(상세) · `StrategyRunList`(목록) 0건 ·
 *   `ScheduledStrategyPanel` 의 2건은 **등록 요청 본문**(`use_market_exit: true`)이고
 *   그리는 자리가 아니다. 2026-10-14 부터 전략마켓 상세 표와 등록 폼은 이 값을
 *   **글자로 적는데**(`marketplaceMarketExitRow` · `marketExitClone`), 등록해서
 *   **돌고 있는** 전략을 열면 그 글자가 사라졌다 — 지정가로 등록한 고객이
 *   「왜 익절선에 닿았는데 아직 보유 중인가」를 물을 자리가 0곳이었다.
 *
 * ★어휘를 0글자 새로 짓지 않았다★ 값·고지는 전략마켓 상세 표가 쓰는 그 한 벌
 * (`marketExitRowVerdict`)에서 꺼내 온다 — 갈라지면 마켓에서 「지정가 (체결되지
 * 않을 수 있음)」 을 읽고 복제한 고객이 제 전략 상세에서 **다른 말**을 읽는다.
 * 행 이름(`EXIT_ORDER_TYPE_LABEL`)도 그 표의 행 이름 그대로다
 * (`components/marketplace/TemplateDetailModal.tsx:169` — 시험이 그 줄을 읽어 견준다).
 *
 * ★모르면 침묵한다(§178)★ 구버전 서버가 이 칸을 안 주면(`undefined`) **0픽셀** 이다 —
 * 서버 기본값이 `True`(`models.py` · `scheduled_strategy.py:119`)라는 사실로
 * 「시장가다」 라고 단정하면 그 기본값이 바뀌는 날 화면이 거짓말을 한다.
 *
 * ★시장가(기본값)에도 0픽셀이다★ 마켓 상세 표는 둘 다 행을 세우지만(표는 ⟪침묵⟫ 을
 * 시장가로 읽을 길이 없다) 이 자리는 **경고 줄**이고 이웃 줄들
 * (`creditStrategyNote`·`sellAtCloseSavedNote`)과 같은 규칙이다 — ⟪위험한 쪽이
 * 켜진 회만⟫ 적는다. 그러므로 **거의 모든 고객 화면은 0픽셀도 안 바뀐다.**
 *
 * ★끝난 전략에는 0픽셀★ 더 팔 것이 없는 전략에 「어떻게 팔린다」를 앞날의 이야기로
 * 적으면 거짓이다. 문은 같은 패널 이웃들이 쓰는 그 한 벌
 * (`scheduledGroup(...) === 'active'` = `!TERMINAL_STATUS` 와 같은 다섯) 이고,
 * ★`paused` 는 안 막는다★ — 멈춰 둬도 이미 산 보유분은 그대로 남아 재개하면
 * 그 방식으로 팔린다(`creditStrategyNote` 가 문을 넓힌 그 근거와 같다).
 *
 * ★바꾸기 칸 0개★ 읽기 한 줄뿐이다 — 저장된 값 0글자 바뀜 · 실자금 주문 경로 0줄.
 * ★금액·수익률을 한 글자도 말하지 않는다★ 어떻게 파는가만 적는다.
 */

import { marketExitRowVerdict } from './marketplaceMarketExitRow'
import { scheduledGroup } from './strategyRunPausedSummary'

/** 전략마켓 상세 표의 그 행 이름 그대로 — `TemplateDetailModal.tsx:169`. */
export const EXIT_ORDER_TYPE_LABEL = '청산 주문'

/**
 * 좁은 목록 행에 넣는 배지 글자 — `CREDIT_STRATEGY_BADGE` 와 **같은 꼴**(기호 + 짧은 말).
 *
 * ★새 낱말을 0글자 지었다★ 두 토막이 전부 위의 한 벌에서 잘라 온 것이다 ::
 * 「지정가」 는 마켓 상세 표의 값(`'지정가 (체결되지 않을 수 있음)'`)의 머리이고
 * 「청산」 은 그 표의 행 이름(`EXIT_ORDER_TYPE_LABEL`)의 머리다. 목록 행은 상세의
 * 180자를 넣을 폭이 없어(형제 배지 둘이 이미 `min-w-0 truncate` 로 줄어든다) **짧은
 * 배지 + `title` 툴팁** 꼴을 쓴다 — 툴팁은 상세가 적는 그 한 줄
 * (`exitOrderTypeSavedNote`)이라, 목록에서 보고 상세로 들어온 고객이 읽는 말이 같다.
 */
export const EXIT_ORDER_TYPE_BADGE = `⚠ ${
  (marketExitRowVerdict({ useMarketExit: false }).value ?? '').split(' (')[0]
} ${EXIT_ORDER_TYPE_LABEL.split(' ')[0]}`

export type ExitOrderTypeSavedKind =
  /** 끝난 전략(청산완료·만료·취소) — 앞날의 이야기를 적지 않는다. */
  | 'closed'
  /** 서버가 이 칸을 안 줬다(구버전) — 단정하지 않는다. */
  | 'absent'
  /** 시장가 청산(기본값·권장) — 적을 위험이 없다. */
  | 'market'
  /** 지정가 청산 — 체결되지 않고 보유가 남을 수 있다. 이 회에만 적는다. */
  | 'limit'

export interface ExitOrderTypeSavedInput {
  /** 조회 응답의 `use_market_exit`. 구버전 서버는 안 준다(`undefined` = 모름). */
  useMarketExit?: unknown
  /** 그 전략의 상태(`pending_entry`·`entered`·… ). */
  status?: string | null
}

export interface ExitOrderTypeSavedVerdict {
  kind: ExitOrderTypeSavedKind
  /** 상세에 적을 한 줄. 적을 것이 없으면 `null`(0픽셀). */
  note: string | null
}

/**
 * 돌고 있는 이 전략의 청산 주문을 상세에 적어야 하는가 — 그리고 어느 글자인가.
 *
 * 판정과 글자가 **같은 함수**에서 나온다 — 갈라지면 화면이 거짓말을 한다.
 */
export function exitOrderTypeSavedVerdict(
  input: ExitOrderTypeSavedInput,
): ExitOrderTypeSavedVerdict {
  if (scheduledGroup(input.status) !== 'active') return { kind: 'closed', note: null }

  // `true`(boolean)만 참으로 본다 — `'false'`·`0`·`{}` 는 서버가 준 값이 아니다.
  const row = marketExitRowVerdict({
    useMarketExit:
      input.useMarketExit === true ? true : input.useMarketExit === false ? false : undefined,
  })
  if (row.kind !== 'limit' || !row.value || !row.note) {
    return { kind: row.kind === 'market' ? 'market' : 'absent', note: null }
  }
  return { kind: 'limit', note: `${EXIT_ORDER_TYPE_LABEL} — ${row.value}. ${row.note}` }
}

/** 상세에 이 줄을 세워야 하는가. */
export function exitOrderTypeSavedApplies(input: ExitOrderTypeSavedInput): boolean {
  return exitOrderTypeSavedVerdict(input).kind === 'limit'
}

/** 상세에 적는 한 줄. 적을 것이 없으면 `null`. */
export function exitOrderTypeSavedNote(input: ExitOrderTypeSavedInput): string | null {
  return exitOrderTypeSavedVerdict(input).note
}

/**
 * 좁은 목록 행에 「⚠ 지정가 청산」 을 적어도 되는가 — 그리고 어느 글자인가.
 *
 * ★판정은 상세와 **같은 한 벌**이다★ `exitOrderTypeSavedApplies` 그대로 부른다 —
 * 같은 전략이 목록에서는 서고 상세에서는 사라지면(그 반대도) 어느 쪽이 맞는지
 * 고객이 판단할 근거가 없다. 꼴만 좁은 행에 맞춰 짧다.
 * 형제 `creditStrategyBadgeText` 와 같은 자리·같은 반환꼴(`''` = 0픽셀)이다.
 *
 * @returns `'⚠ 지정가 청산'`, 또는 적을 것이 없으면 `''`.
 */
export function exitOrderTypeBadgeText(
  status: string | null | undefined,
  useMarketExit?: unknown,
): string {
  return exitOrderTypeSavedApplies({ useMarketExit, status }) ? EXIT_ORDER_TYPE_BADGE : ''
}
