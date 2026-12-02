/**
 * 마켓 템플릿의 «청산 주문(`use_market_exit`)» 이 PC '내 것으로 복제'에서
 * **말없이 시장가로 바뀌던** 것 — 데스크톱 (2026-10-14)
 *
 * ★고치기 전에 있던 것(소스로 셌다 · 추측 0건)★
 * ⑴ 게시본은 이 칸을 싣고 온다 — `app/api/routes/marketplace.py`
 *   `STRATEGY_SETTING_FIELDS:73` 의 `use_market_exit`.
 * ⑵ 그런데 PC 등록 폼의 프리필(`StrategyForm` Phase C1)에는 이 칸이 **0줄**이었고,
 *   등록 본문은 `use_market_exit: true` 를 **못박았다**(`StrategyForm.tsx:1046`).
 * ⑶ 폰은 같은 값을 **살린다** — `src/lib/marketplacePrefill.ts` 가 `fields.marketExit`
 *   로 담고 `app/scheduled-new.tsx` 가 「매도는 시장가」 스위치에 꽂는다.
 * ⇒ **같은 템플릿을 폰으로 복제하면 지정가 전략이, PC 로 복제하면 시장가 전략이**
 *   등록됐다. 2026-10-14 부터 마켓 상세의 설정 표는 그 템플릿을 「청산 주문 /
 *   지정가 (체결되지 않을 수 있음)」 라고 **적는다**(`marketplaceMarketExitRow.ts`) —
 *   표가 지정가라고 적어 두고 PC 복제는 시장가로 등록하는 셈이었다.
 *
 * ★무엇이 달라지는가★ 지정가 청산은 그 시점 조회가에 걸리고(네 자리 모두 한도가격이
 * `current_price` — `scheduled_strategy_engine.py:2582`·`:3295`·`:3437`·`:3847`)
 * 그 호가를 지나쳐 떨어지면 **체결되지 않고 보유가 그대로 남는다**. 시장가는 즉시
 * 나간다. 같은 「+2% 익절」 이라도 둘은 다른 전략이다.
 *
 * ★2026-10-14 — 그 폼에 칸이 섰다★ 직전 조각은 ⟪복제한 값을 버리지 않는 것⟫ 까지였고
 * (바꿀 자리는 모바일 앱밖에 없었다), 이제 등록 폼 [상세설정] 의 「청산 주문」 칸
 * (`MARKET_EXIT_FORM_CHOICES`)에서 **고칠 수 있다**. 값을 몰래 지키면 화면에
 * 0픽셀인 설정이 등록되므로, 복제가 지정가를 들고 온 회에만 그 사실을 **글자로**
 * 적는다 — 토스트 한 줄(`short`)과 「1회 투입금」 아래 한 줄(`note`) · 그 줄이
 * 가리키는 자리가 이제 **이 앱 안**이다.
 *
 * ★말하지 않는 회★
 * - `true`      — 이 폼이 여태 못박던 값과 같다. 등록도 화면도 **한 글자도 안 바뀐다.**
 * - `undefined` — 칸이 없는 옛 게시본. 서버 기본값이 `True` 라는 사실
 *   (`models.py:572`·`scheduled_strategy.py:119`)로 「시장가다」 라고 단정하지 않고,
 *   종전 그대로 등록한다(§178 — 모르는 것을 말하지 않는다).
 *
 * ★금액·수익률을 한 글자도 말하지 않는다★ 어떻게 파는가만 적는다.
 */
import { marketExitRowVerdict } from './marketplaceMarketExitRow'

/** 복제가 이 값을 안 들고 왔을 때 폼이 싣는 값 — 여태 못박혀 있던 그 값이다.
 *  폼 「청산 주문」 칸의 기본값도 이것이다 ⟹ ★복제가 아닌 등록의 요청 본문은
 *  어제와 한 바이트도 같다★. */
export const MARKET_EXIT_CLONE_FALLBACK = true

/**
 * 폼 「청산 주문」 칸의 두 갈래.
 *
 * ★글자를 새로 짓지 않았다★ 마켓 상세의 설정 표가 쓰는 그 한 벌
 * (`marketExitRowVerdict`)에서 꺼내 온다 — 갈라지면 상세에서 「지정가 (체결되지
 * 않을 수 있음)」 을 읽고 폼으로 온 고객이 ⟪다른 말⟫ 을 고르게 된다.
 * ★순서★ 권장하는 쪽(시장가 · 이 폼의 기본값)이 먼저다.
 */
export const MARKET_EXIT_FORM_CHOICES: ReadonlyArray<{ sent: boolean; label: string }> = [
  { sent: true, label: marketExitRowVerdict({ useMarketExit: true }).value as string },
  { sent: false, label: marketExitRowVerdict({ useMarketExit: false }).value as string },
]

export type MarketExitCloneOutcome =
  /** 게시본에 칸 자체가 없다(옛 게시본) — 종전대로 등록하고 침묵한다. */
  | 'absent'
  /** 시장가 청산 — 폼이 여태 보내던 값과 같다. 침묵한다. */
  | 'market'
  /** 지정가 청산 — 복제한 값을 지키고, 그 사실을 적는다. */
  | 'limit'

export interface MarketExitCloneInput {
  /** `payload.use_market_exit`. 옛 게시본에는 이 칸이 없다(`undefined`). */
  useMarketExit?: boolean | null
}

export interface MarketExitCloneVerdict {
  outcome: MarketExitCloneOutcome
  /** 폼이 등록 본문에 실을 값(`use_market_exit`). */
  sent: boolean
  /** 복제 토스트처럼 자리가 좁은 곳에 쓰는 한 줄. 할 말이 없으면 `null`. */
  short: string | null
  /** 폼 칸 아래에 펼치는 한 줄. 할 말이 없으면 `null`. */
  note: string | null
}

/**
 * 마켓 템플릿을 PC 폼으로 복제할 때 «청산 주문» 이 어떻게 등록되는가.
 * 판정은 한 벌이고, 등록 본문에 실리는 값(`sent`)과 고객에게 적는 글자가
 * **같은 함수**에서 나온다 — 갈라지면 화면이 거짓말을 한다.
 */
export function marketExitTemplateClone(t: MarketExitCloneInput): MarketExitCloneVerdict {
  if (t.useMarketExit === false) {
    return {
      outcome: 'limit',
      sent: false,
      short: '청산 주문은 템플릿 그대로 지정가로 등록됩니다 — 체결되지 않을 수 있습니다',
      note: '이 템플릿의 청산 주문은 시장가가 아니라 그 시점의 조회가에 걸리는 지정가입니다 — 복제한 값 그대로 등록됩니다(익절·손절·트레일링·보유선·절반매도·자동보유선·분할매도·종가매도 청산 전부). 가격이 그 아래로 지나가면 체결되지 않고 보유가 그대로 남습니다. 시장가로 바꾸려면 아래 [상세설정] 을 펴고 「청산 주문」 칸을 「시장가 (체결 우선)」 으로 고르세요.',
    }
  }
  if (t.useMarketExit === true) {
    return { outcome: 'market', sent: true, short: null, note: null }
  }
  return { outcome: 'absent', sent: MARKET_EXIT_CLONE_FALLBACK, short: null, note: null }
}

/** 좁은 자리용 한 줄. 종전과 달라지는 것이 없으면 `null`(침묵). */
export function marketExitTemplateCloneShort(t: MarketExitCloneInput): string | null {
  return marketExitTemplateClone(t).short
}

/**
 * 폼 「청산 주문」 칸이 ⟪지정가⟫ 일 때 ★칸 바로 아래★ 에 서는 한 줄.
 *
 * ★왜 칸의 글자만으로는 모자라는가 — 재 보고 적는다(§178)★ 지정가 쪽 선택지
 * 글말(18자)이 다 보이려면 209px(100%)~292.19px(145%)이 필요한데, 이 폼이 서는
 * 주문열에서 칸이 ★실제로 받는 폭★ 은 202px(260px열·100%)~142.22px(220px열·145%)
 * 뿐이다(`_measure_mktexitsel.cjs` · 주문열 3프리셋+모달 × 배율 4 실측).
 * `<select>` 는 말줄임표도 없이 ★자른다★ — 220px열·145% 에서는 ★18자 중 6자★
 * (「지정가 (체」)만 남는다. ⟪지정가⟫ 세 글자는 32회 전부에서 보이므로 **어느
 * 쪽인지는 가려지지 않지만**, ★왜 위험한지를 적은 괄호가 잘려 나간다★.
 *
 * ★복제 고지(`note`)와 자리가 다르다★ 복제 고지는 [상세설정]이 접힌 고객에게도
 * 보이도록 「1회 투입금」 아래 늘 보이는 자리에 선다. 이 줄은 ⟪칸을 보고 있는⟫
 * 고객 앞, 잘린 그 칸 바로 아래다. 기본값(시장가)에서는 ★0픽셀★ 이다.
 */
export const MARKET_EXIT_LIMIT_FIELD_NOTE =
  '지정가 청산은 그 시점의 조회가에 걸립니다 — 가격이 그 아래로 지나가면 체결되지 않고 보유가 그대로 남습니다. 즉시 청산하려면 「시장가 (체결 우선)」 을 고르세요.'

/** 칸 아래 한 줄. 기본값(시장가)에서는 `null`(침묵 · 0픽셀). */
export function marketExitFieldNote(sent: boolean): string | null {
  return sent ? null : MARKET_EXIT_LIMIT_FIELD_NOTE
}
