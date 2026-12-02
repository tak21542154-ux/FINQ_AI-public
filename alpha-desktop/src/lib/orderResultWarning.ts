/**
 * orderResultWarning — 주문 결과창에서 **「다시 내기 전에 확인하라」를 따로 떼어 내는** 판정 (순수 · PC)
 *
 * ★왜 있나 — 2026-09-09 실측(BACKLOG 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ″)★ 추측 0건, 소스로 셌다.
 *
 * 주문이 **접수됐는지 모르는 회**에 화면이 할 말은 두 가지가 섞여 있다 —
 * ⑴ 무슨 일이 있었는가(참고), ⑵ **다시 누르기 전에 무엇을 확인하라**(행동).
 * ⑵ 를 안 읽고 버튼을 한 번 더 누르면 **실자금 이중주문**이다. 그런데 지금은
 * 백엔드도 프론트도 그 둘을 **한 줄로** 만들고, 화면은 그것을 한 문단으로 싣는다:
 *
 *   · 백엔드 `services/order_error_text.py:53` `ORDER_ERROR_TAIL` —
 *     「… 같은 주문을 다시 내기 전에 미체결 목록과 체결내역을 반드시 확인해 주세요.」
 *     가 head 문장·`(오류 종류: …)` 와 한 문자열로 이어져 `detail` 로 온다.
 *   · `backendOrderFailText`(타임아웃) — 「… 다시 누르기 전에 체결내역을 먼저
 *     확인해주세요(이중 주문이 될 수 있습니다)」
 *   · `manualOrderFailText`(브리지 타임아웃) — 같은 모양(`where` 만 갈린다).
 *
 * 그 셋 다 `OrderPanel` 의 결과 상자(`feedback.msg`)에 **통짜로** 들어가
 * `text-xxs` 한 덩어리로 그려졌다. 가장 중요한 한 줄이 가장 안 보이는 자리에 있었다.
 *
 * ★문구를 새로 만들지 않는다★ 이 파일은 **이미 있는 문장을 자를 뿐**이다. 한 글자도
 * 더 쓰지 않고, 못 자르면 원문을 그대로 돌려준다(`warning: null`). 화면에서 사라지는
 * 글자도 없다 — 자른 조각을 둘로 나눠 그리는 것뿐이다.
 *
 * ★못 가르면 아무것도 강조하지 않는다(§178)★ 「모름 갈래인 것 같다」고 추측해서
 * 경고를 씌우면, 증권사가 분명히 거절한 회(체결내역에 아무것도 없는 회)에도
 * 「확인해 보라」고 말하게 된다.
 *
 * ★2026-09-09 — 결과창만의 것이 아니게 됐다(BACKLOG 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ⁗)★
 * 미체결 표의 [정정]·[취소] 는 결과창이 아니라 **토스트**로 말한다. 그 두 자리도
 * 「접수됐는지 모른다」 갈래를 갖는데(`manualOrderFailText` 의 `cancel`·`modify`),
 * 문장 모양이 달라 여기서 **한 번도 갈리지 않았다** — 아래 `CHECK_FIRST_CLAUSE`.
 */

/**
 * 결과 문장에서 떼어 낼 «행동» 절.
 *
 * · `다시 누르기/내기/시도하기 전에` … `확인해(  )주세요` 까지가 한 벌이다.
 * · 앞의 `같은 주문을` 은 백엔드 꼬리에만 있다 — 남겨 두면 본문 끝에 토막으로 남는다.
 * · 뒤 괄호는 **붙여 쓴 것만** 가져온다. `확인해주세요(이중 주문이 될 수 있습니다)` 는
 *   그 경고의 일부지만, `확인해 주세요. (오류 종류: ReadTimeout)` 은 운영자용 참조라
 *   경고가 아니다 — 실제 두 문자열이 그 자리에서 띄어쓰기로 갈린다.
 */
const ACTION_CLAUSE =
  /(?:같은 주문을 )?다시 (?:누르기|내기|시도하기) 전에[\s\S]*?확인해\s?주세요\.?(?:\([^)]*\))?/

/**
 * 취소·정정은 «다시 X 전에» 라고 말하지 않는다 — 확인할 곳을 먼저 대고 「먼저
 * 확인해주세요」로 끝난다(`manualOrderFailText` 의 `cancel`·`modify` 갈래):
 *
 *   `주문 취소 요청의 응답이 오지 않았습니다 — 취소가 접수됐는지 알 수 없습니다.
 *    「미체결」 표에 그 주문이 남아 있는지 먼저 확인해주세요(이미 취소됐을 수 있습니다)`
 *
 * 그래서 위 한 벌로는 못 갈랐다. 마침표 뒤의 그 한 문장이 «행동» 절이다.
 */
const CHECK_FIRST_CLAUSE = /[^.]*먼저 확인해\s?주세요\.?(?:\([^)]*\))?/

/**
 * 결과가 **모른다고 문장 스스로 말한** 회인가.
 *
 * ★왜 이 빗장이 필요한가(§178)★ 「먼저 확인해주세요」는 결과를 **아는** 회에도
 * 나온다 — `브리지가 사유를 주지 않았습니다. 체결내역을 확인해주세요` 처럼.
 * 그런 회까지 ⚠️ 로 강조하면 **없는 불확실을 지어내는** 것이다. 문장이 스스로
 * 「알 수 없습니다」라고 적은 회에만 두 번째 벌을 댄다.
 */
const UNKNOWN_MARK = /알 수 없습니다/

export interface OrderResultParts {
  /** 경고를 뺀 나머지. 못 갈랐으면 원문 그대로. */
  body: string
  /** 눈에 띄게 그릴 «행동» 한 줄. 없으면 null — 그때는 아무것도 강조하지 않는다. */
  warning: string | null
}

/** 본문을 다시 이을 때 생기는 토막(끊긴 줄표·겹친 공백)만 정리한다. 낱말은 안 건드린다. */
function joinBody(before: string, after: string): string {
  const head = before.replace(/[\s]*[—–-]\s*$/, ' ').trimEnd()
  const tail = after.trimStart()
  return [head, tail].filter(Boolean).join(' ').replace(/\s{2,}/g, ' ').trim()
}

/**
 * 주문 결과 문장을 «참고»와 «행동»으로 가른다.
 *
 * @param msg `feedback.msg` 그대로.
 */
export function orderResultParts(msg: string | null | undefined): OrderResultParts {
  const text = (msg ?? '').trim()
  if (!text) return { body: msg ?? '', warning: null }

  const m = ACTION_CLAUSE.exec(text) ?? (UNKNOWN_MARK.test(text) ? CHECK_FIRST_CLAUSE.exec(text) : null)
  if (!m || m.index < 0) return { body: text, warning: null }

  const warning = m[0].trim()
  const body = joinBody(text.slice(0, m.index), text.slice(m.index + m[0].length))
  // 본문이 통째로 경고였던 회 — 빈 상자를 그리지 않게 원문을 본문으로 남긴다.
  if (!body) return { body: warning, warning: null }
  return { body, warning }
}
