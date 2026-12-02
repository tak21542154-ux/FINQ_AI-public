/**
 * orderFailToast — 실패 문구를 **토스트에 두 조각으로** 싣는다 (PC)
 *
 * ★왜 있나 — 2026-09-09 실측(BACKLOG 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ⁗)★ 추측 0건, 소스로 셌다.
 *
 * 주문 **본진**(`OrderPanel`)은 결과 상자를 가지고 있어 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ″ 에서
 * 「다시 누르기 전에 확인하라」를 따로 떼어 그릴 수 있었다. 그런데 미체결 표의
 * [정정]·[취소](`PortfolioPanel`)는 **토스트**로 말하고, 토스트는 문자열 하나만
 * 받았다 — 갈라 그릴 자리가 없어 그 한 줄이 본문에 섞였다.
 *
 * 그 두 자리에도 「접수됐는지 모른다」 갈래가 있다(`manualOrderFailText` 의
 * `cancel`·`modify` — 브리지가 5초 안에 답하지 않은 회). 취소·정정은 **이미
 * 나간 주문을 건드리는 요청**이라 한 번 더 누르면 두 번 취소·두 번 정정이 되고,
 * 키움은 그때 원주문번호가 바뀌어 있어 무슨 일이 났는지 더 알기 어렵다.
 *
 * ★문구를 새로 만들지 않는다★ 자르는 판정은 `orderResultParts` 한 벌이고,
 * 여기는 그 결과를 토스트에 실을 뿐이다. 못 가른 회에는 `warning` 이 `null`
 * 이라 **종전과 글자 하나 다르지 않다**(§178 — 결과가 분명한 실패에까지
 * 「확인해 보라」를 씌우지 않는다).
 */

import { toastError } from '../components/Toast'
import { orderResultParts } from './orderResultWarning'

/** 실패 문구를 «참고»와 «행동»으로 갈라 실패 토스트로 띄운다. */
export function toastOrderFail(msg: string): void {
  const { body, warning } = orderResultParts(msg)
  toastError(body, { warning })
}
