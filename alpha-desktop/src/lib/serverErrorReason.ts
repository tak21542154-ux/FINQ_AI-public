/**
 * serverErrorReason — 백엔드가 실은 `error: <예외이름>[: <원문 한 줄>]` 에서
 * **증권사·거래소가 실제로 말한 것만** 꺼내는 한 벌.
 *
 * ★왜 있나(2026-09-19 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹ᵇ²ᵝ¹ᵅ¹ · ᵝ¹ᵝ — 소스로 셌다)★
 * 앞 회차(`15cb3a870`·`aaacaeae9`)가 백엔드에 사유 원문을 싣게 했다. 그래서 PC 의
 * 두 자리는 이제 서버 문자열을 **통째로** 옮긴다:
 *  · `stockBalanceLink.ts` — 「… · error: RuntimeError: EGW00123 기간이 만료된 …」
 *  · `instanceAssetNote.ts` — 「… · error: RuntimeError: error_code=40300 … ·」
 * 앞의 `error:` 도 뒤의 예외 이름(`RuntimeError`)도 **고객에게 뜻이 없다.**
 * 정작 읽어야 할 것(토큰 만료·IP 미등록·호출 제한)은 그 뒤에 있는데, 고객은
 * 「RuntimeError」 를 먼저 읽고 제품 오류로 받아들인다.
 *
 * 폰이 먼저 같은 일을 했다(`alpha-mobile/src/lib/connectCheck.balanceRejectedSaid`).
 * **꼴을 글자 그대로 맞춘다** — 같은 거절이 폰과 PC 에서 다른 글자로 서면 고객은
 * 다른 일이 벌어진 줄 안다.
 *
 * ★지어내지 않는다(§178)★ 예외 이름만 오고 원문이 없는 회(`error: TimeoutError`)는
 * 꺼낼 것이 **없다** — 그때는 빈 문자열이고, 부르는 쪽이 사유 자리를 통째로 뺀다.
 */

/**
 * 거래소가 실제로 말한 한 줄 앞에 세우는 말. **폰과 같은 글자**를 쓴다
 * (`alpha-mobile/src/lib/connectCheck.rejectedDetail`). 같은 거절이 기기마다 다른
 * 말로 서면 고객은 다른 일이 벌어진 줄 안다.
 *
 * ★여기에 둔 이유(2026-09-19 조각 ᵝ¹ᵅ¹ᵇ)★ 종전에는 `instanceAssetNote.ts` 안에
 * 있었는데, 같은 말을 쓸 자리가 셋이 됐다(평가금액 칸 · 연결 확인 · 그 밖의 사유).
 * 사유를 꺼내는 한 벌과 **같은 파일**에 두어야 한 자리만 고쳐도 셋이 같이 움직인다.
 */
export const COIN_SAID_LABEL = '거래소가 알려 온 사유: '

/**
 * `error: <예외이름>: <원문>` → `<원문>`.
 *
 * @returns 이 꼴이 아니거나 원문이 없으면 `''`.
 */
export function serverErrorSaid(reason: string | null | undefined): string {
  const r = (reason ?? '').trim()
  if (!r.startsWith('error:')) return ''
  const detail = r.slice(6).trim()
  const cut = detail.indexOf(':')
  return cut >= 0 ? detail.slice(cut + 1).trim() : ''
}

/**
 * 사유 자리에 **찍어도 되는 것**만 돌려준다.
 *
 * · `error: …` 꼴 → `{label}` + 예외 이름을 지운 원문
 *   (원문이 없으면 `null` — 사유 자리를 통째로 뺀다)
 * · 그 밖의 사유(`unreadable_balance` 등) → **그대로**. 이것은 증권사·거래소가
 *   한 말이 아니라 우리 서버의 갈래 이름이라 `label` 을 붙이지 않는다. 모르는
 *   값을 해석하지도 않는다(§178) — 종전 화면과 한 글자도 다르지 않다.
 * · 빈 값 → `null`
 *
 * @param label 원문 앞에 세울 말(예: `'증권사가 알려 온 사유: '`).
 */
export function customerReasonTail(
  reason: string | null | undefined,
  label: string,
): string | null {
  const r = (reason ?? '').trim()
  if (!r) return null
  if (r.startsWith('error:')) {
    const said = serverErrorSaid(r)
    return said ? `${label}${said}` : null
  }
  return r
}
