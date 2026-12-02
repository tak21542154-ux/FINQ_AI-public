/**
 * deadInstanceRegisterBlock — 「이 계좌로는 주문이 나가지 않습니다」를 **한 벌**로 말한다 (순수)
 *
 * ★왜 있나 — 같은 문장이 이미 두 벌이었다 (2026-09-20 · BACKLOG ᵈʳᵛ-a¹)★
 * 이 한 줄은 `strategySubmitGate`(버튼 위 사유)와 `StrategyForm.handleSave`(토스트)가
 * **각자 손으로 베껴** 갖고 있었다. 한쪽 문구를 고치면 같은 화면의 위아래가 다른 말을
 * 한다 — 이 코드베이스가 실제로 여러 번 겪은 꼴이다(`orderResultWarning.test.ts` ·
 * `deadInstanceNotice` 의 `DISPLAY_NAME` 사본). 그래서 문장은 여기 한 곳에만 둔다.
 *
 * ★판정을 새로 짜지 않는다★ "붙을 수 있는가" 는 `deadInstanceNotice` → `brokerSupport`
 * 한 벌이다. 백엔드에 어댑터가 생겨 그 목록에서 빠지면 이 막음도 같이 사라진다.
 */
import { deadInstanceNotice } from './deadInstanceNotice'

/** `deadInstanceNotice()` 가 준 고지에서 화면에 실을 한 줄을 만든다. */
export function deadInstanceBlockLine(dead: { mark: string; text: string }): string {
  return `${dead.mark} 이 계좌로는 주문이 나가지 않습니다 — ${dead.text}`
}

/**
 * 이 계좌에 전략을 등록해도 되는가. 막을 이유가 없으면 `null` — 그때 화면은
 * 아무 말도 하지 않는다. 모르는 `brokerType` 도 `null` 이다(§178 — 근거 없이 막지 않는다).
 */
export function deadInstanceRegisterBlock(
  inst: { brokerType?: string | null; brokerName?: string | null } | null | undefined,
): string | null {
  const dead = deadInstanceNotice(inst)
  return dead ? deadInstanceBlockLine(dead) : null
}
