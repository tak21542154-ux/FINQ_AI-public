/**
 * serverErrorReason — 백엔드가 실은 `error: <예외이름>[: <원문 한 줄>]` 에서
 * **증권사·거래소가 실제로 말한 것만** 꺼내는 한 벌.
 *
 * ★왜 있나(2026-09-19 조각 ᵝ¹ᵅ¹ᵃ¹ · 소스로 셌다)★ 폰에는 같은 여섯 줄이 **두 벌**
 * 있었다 — `connectCheck.balanceRejectedSaid`(연결 확인)와
 * `coinOpenOrders.openOrdersReasonNote`(미체결 칸)가 각각 `slice(6)`·`indexOf(':')`
 * 를 손수 적었고, **원문이 없는 회의 행동만 달랐다** — 미체결 칸만
 * 「… (TimeoutError).」 처럼 예외 이름을 남겼다. 「TimeoutError」 는 고객에게 아무
 * 뜻이 없다. PC 는 이미 한 벌로 모아 그 글자를 버렸다(`93976991d` ·
 * `alpha-desktop/src/lib/serverErrorReason.ts`) — 폰도 같은 꼴로 맞춘다.
 *
 * ★꼴을 글자 그대로 맞춘다★ 같은 거절이 폰과 PC 에서 다른 글자로 서면 고객은 다른
 * 일이 벌어진 줄 안다.
 *
 * ★지어내지 않는다(§178)★ 예외 이름만 오고 원문이 없는 회(`error: TimeoutError`)는
 * 꺼낼 것이 **없다** — 그때는 빈 문자열이고, 부르는 쪽이 사유 자리를 통째로 뺀다.
 */

/**
 * `error: <예외이름>: <원문>` → `<원문>`.
 *
 * @returns 이 꼴이 아니거나 원문이 없으면 `''`.
 */
export function serverErrorSaid(reason: string | null | undefined): string {
  const r = (reason ?? '').trim();
  if (!r.startsWith('error:')) return '';
  const detail = r.slice(6).trim();
  const cut = detail.indexOf(':');
  return cut >= 0 ? detail.slice(cut + 1).trim() : '';
}
