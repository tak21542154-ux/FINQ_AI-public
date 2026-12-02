/**
 * quickActionResult — 빠른 실행(동시매입·잔고일괄매도) 상자에서 **「다시 누르기 전에
 * 확인하라」를 따로 떼어 내는** 판정 (순수 · PC)
 *
 * ★왜 있나 — 2026-09-09 실측(BACKLOG 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ⁗² · ⓐ…⁗¹¹¹)★
 * 추측 0건, 소스로 셌다.
 *
 * 주문 본진(`OrderPanel`)은 결과 상자를 갈라 그리고, 미체결 표의 [정정]·[취소]는
 * 토스트를 갈라 싣는다(`orderFailToast`). 그런데 **빠른 실행**(`QuickActions`)은
 * 토스트도 결과창도 아닌 **제 상자**에 `setMsg` 로 통짜 문자열을 그렸다 — 그래서
 * 「접수됐는지 모른다」 갈래의 마지막 한 줄이 한 번도 강조된 적이 없다.
 *
 * ★이 자리가 가장 잘 닿는다★ 브리지의 `debounce timeout`(직전 동일 주문과 합쳐졌는데
 * 그 주문이 안 끝난 회 — `manualOrderFailText` 의 ⓔ)은 **같은 주문을 연달아 낼 때**
 * 나는 갈래다. 「동시매입」·「잔고일괄매도」는 버튼 한 번이 곧 같은 주문이라 여기서
 * 가장 잘 만난다. 그런데 화면이 가장 약하게 말하고 있었다(§178).
 *
 * ★문구를 새로 만들지 않는다★ 자르는 판정은 `orderResultParts` 한 벌 그대로다.
 * 여기는 ⑴ 한 줄짜리 결과를 그대로 넘기고, ⑵ 종목별로 **이어 붙이는** 일괄매도
 * 결과는 붙이기 **전에** 줄마다 갈라서 경고를 한 번만 모은다.
 *
 * ★왜 붙인 뒤에 못 자르나★ 일괄매도는 `005930: … / 000660: …` 처럼 여러 줄을 한
 * 문자열로 잇는다(`errors.push`). `orderResultParts` 는 **첫 번째** 행동 절만 떼므로
 * 뒤 종목의 같은 문장은 본문에 남는다 — 그래서 붙이기 전에 가른다.
 */

import { orderResultParts } from './orderResultWarning'
import { bridgeMarketOrdersAcceptedText } from './bridgeOrderAcceptedText'

export interface QuickActionResultParts {
  /** 상자에 그릴 본문(«행동» 절을 뺀 것). 못 갈랐으면 원문 그대로. */
  body: string
  /** 눈에 띄게 따로 그릴 «행동» 한 줄. 없으면 null — 그때는 아무것도 강조하지 않는다. */
  warning: string | null
}

/** 한 줄짜리 결과(동시매입·안내·성공) — 판정 한 벌을 그대로 쓴다. */
export function quickActionResultParts(msg: string | null | undefined): QuickActionResultParts {
  const parts = orderResultParts(msg)
  return { body: parts.body, warning: parts.warning }
}

/** 일괄매도에서 실패한 한 종목. `text` 는 `manualOrderFailText` 가 만든 문장 그대로다. */
export interface BulkSellFailure {
  code: string
  /**
   * 잔고 목록에 뜨는 종목 이름(`p.name`). **못 받으면 붙이지 않는다** — 코드에서
   * 이름을 추측하거나 지어내지 않는다(§178).
   */
  name?: string
  text: string
}

/**
 * 고객이 부르는 이름으로 부른다 — `삼성전자(005930)`.
 *
 * 고객이 잔고 표에서 읽는 것은 **이름**이고 화면이 말하던 것은 **코드**뿐이었다.
 * 이름을 못 받은 회에는 종전처럼 코드만 그린다(붙일 것이 없으면 안 붙인다).
 * 이름과 코드가 같은 값으로 들어오는 회(브리지가 이름 칸에 코드를 채운 회)에는
 * `005930(005930)` 이 되지 않도록 한 번만 적는다.
 */
function stockLabel(f: BulkSellFailure): string {
  const name = f.name?.trim() ?? ''
  if (!name || name === f.code) return f.code
  if (!f.code) return name
  return `${name}(${f.code})`
}

/**
 * 잔고일괄매도 결과 — 종목별 실패를 이어 붙이되 «행동» 절은 한 번만 모은다.
 *
 * ★본문 형식★
 * `매도 {okCount}/{total} 완료` + 실패가 있으면 ` — {종목}: {사유} / {종목}: {사유}`.
 * `{종목}` 은 이름을 받은 회에 `삼성전자(005930)`, 못 받은 회에 `005930` 이다.
 * 갈리는 것은 **각 사유의 꼬리**뿐이고, 그 꼬리는 위로 올라가 한 줄로 그려진다.
 * 여기에 «모름»이 섞인 회에만 머리 뒤에 세어 본 갯수가 붙는다(아래).
 *
 * ★경고가 여럿이면 지어서 합치지 않는다★ 오늘 이 자리의 kind 는 `sell` 하나뿐이라
 * 꼬리 문장도 하나뿐이지만(`checkFirstClause('sell')`), 서로 다른 문장이 섞여 들어오면
 * 중복만 걷어 내고 **본 글자 그대로** ` / ` 로 잇는다 — 새 문장을 쓰지 않는다.
 *
 * ★2026-09-09 — 머리가 «실패»와 «모름»을 한 덩어리로 세고 있었다(BACKLOG 조각
 * ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ⁗²²)★ `매도 1/3 완료` 는 **판 것 하나**만 말한다. 나머지 둘 중
 * 어느 것이 키움이 분명히 거절한 줄이고 어느 것이 **접수됐을 수도 있는** 줄인지는
 * 종목별 사유를 끝까지 읽어야만 알았다. 그런데 그 둘은 고객이 할 일이 정반대다 —
 * 거절된 줄은 다시 팔면 되고, 모르는 줄은 **다시 팔기 전에 체결내역을 봐야** 한다.
 * 경고 한 줄은 「확인하라」고 말하지만 **몇 종목을 확인해야 하는지**는 말한 적이 없다.
 *
 * ★갈래는 이미 값으로 있다 — 함수 반환형을 바꾸지 않았다★ `manualOrderFailText` 의
 * «모름» 갈래(ⓓ 응답 없음 · ⓔ 직전 주문과 합쳐짐)만 「알 수 없습니다」+«행동» 절을
 * 달고 나온다. 그래서 `orderResultParts(...).warning !== null` 이 곧 «모름»이다 —
 * 줄마다 이미 부르고 있던 그 판정을 세기만 한다(`manualOrderFailText` 0줄 변경).
 *
 * ★전부 분명한 실패인 회에는 종전과 글자 하나 다르지 않다(§178)★ 셀 «모름»이 없으면
 * 머리는 `매도 1/2 완료` 그대로다 — 없는 불확실을 갯수로 지어내지 않는다.
 *
 * ★2026-09-09 — 갯수는 말했지만 «어느 종목»인지는 말하지 않았다(BACKLOG 조각
 * ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ⁗²²²)★ 머리가 「확인필요 1」이라고 세어 주게 된 뒤에도, 그 한
 * 종목이 다섯 줄 중 **어느 것인지**는 이어 붙인 사유를 끝까지 읽어야 알았다.
 * 강조되는 경고 한 줄은 「체결내역을 확인하라」고만 했지 **무엇의** 체결내역인지는
 * 한 번도 말한 적이 없다. 그래서 경고 줄 앞에 그 문장이 걸린 **종목코드**를 붙인다 —
 * `005930 · 000660: 다시 누르기 전에 …`. 모양은 본문의 `코드: 사유` 와 같은 한 벌이고
 * (같은 말은 같게 보여야 한다), 코드는 본문에 이미 있던 글자다.
 * ★문장은 여전히 지어내지 않는다★ 붙이는 것은 코드뿐이고 꼬리 문장은 본 글자
 * 그대로다. 서로 다른 꼬리가 섞이면 꼬리마다 **제 종목만** 모아 앞에 붙인다.
 *
 * ★2026-09-09 — 말하던 것은 종목«코드»뿐이고 «이름»이 아니었다(BACKLOG 조각
 * ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ⁗²²²¹)★ 고객이 잔고 표에서 읽고 증권사 앱에서 찾는 것은
 * 「삼성전자」인데, 본문도 경고도 「005930」이라고만 했다. 여섯 자리 숫자를
 * 이름으로 되짚는 일이 «다시 누르기 전에 확인하라»는 그 한 줄과 고객 사이에
 * 하나 더 끼어 있었다. 이름은 **잔고 목록에 이미 있던 값**(`p.name`)이라
 * 새로 물어보지 않는다. 본문과 경고를 **함께** 바꾼다 — 같은 종목을 두 줄이
 * 다르게 부르면 어느 쪽이 맞는지 고객이 다시 재야 한다.
 *
 * ★2026-09-19 — 나간 주문이 «어느 표에 서는지» 를 한 번도 말하지 않았다(BACKLOG 조각
 * ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ¹ᵃ³)★ 앞 회차가 빠른실행 [동시매입]·전략패널 셋에 「시장가라 체결된
 * 몫은 「체결」 표에 서고 …」 를 붙일 때, **이 자리만 못 붙이고 남겨 두었다** — 여러
 * 건의 성공·실패가 섞여 「한 건도 안 나간 회」가 있기 때문이다. 그래서 고객은
 * 「매도 3/3 완료」 를 읽고 「미체결」 표를 열었다가 **빈 표**를 보고(시장가는 대개
 * 즉시 체결돼 그 표에서 빠진다) 「안 나갔구나」 로 읽어 한 번 더 눌렀다 — 실자금
 * 이중 매도다. 이 버튼은 **보유 전량**을 파는 자리라 한 번 더 누르면 없는 수량을
 * 판다.
 * ★나간 건수가 0 이면 한 글자도 안 붙는다(§178)★ 붙일 사실이 없다 — 판정은
 * `okCount > 0` 하나이고, 문구는 시장가 한 벌(`bridgeMarketOrdersAcceptedText`)
 * 그대로다. 붙을 때도 「나간 N건:」 으로 **가리키는 범위를 좁혀** 실패한 종목까지
 * 「체결」 표에 있다고 읽히지 않게 한다.
 */
export function bulkSellResultParts(p: {
  okCount: number
  total: number
  failures: BulkSellFailure[]
}): QuickActionResultParts {
  // 꼬리 문장 → 그 문장이 걸린 종목들. Map 이라 **처음 나온 순서**가 유지된다.
  const warnLabels = new Map<string, string[]>()
  let unknown = 0
  const lines = p.failures.map((f) => {
    const parts = orderResultParts(f.text)
    const label = stockLabel(f)
    if (parts.warning) {
      unknown++
      const labels = warnLabels.get(parts.warning) ?? []
      if (label && !labels.includes(label)) labels.push(label)
      warnLabels.set(parts.warning, labels)
    }
    return `${label}: ${parts.body}`
  })
  // 종목을 못 받은 회(빈 문자열)에는 붙일 것이 없으므로 종전처럼 문장만 그린다.
  const warnings = [...warnLabels].map(([text, labels]) =>
    labels.length ? `${labels.join(' · ')}: ${text}` : text)
  // 실패 = 사유가 분명한 줄. 모름 = 접수됐을 수도 있는 줄. 둘을 더하면 실패 목록이다.
  const failed = p.failures.length - unknown
  const counts = [failed > 0 ? `실패 ${failed}` : null, `확인필요 ${unknown}`]
    .filter(Boolean).join(' · ')
  const head = unknown > 0
    ? `매도 ${p.okCount}/${p.total} 완료 (${counts})`
    : `매도 ${p.okCount}/${p.total} 완료`
  // ★나간 것이 있을 때만 표를 가리킨다★ 0건이면 절 자체가 없다(§178).
  //   순서는 [머리] — [실패한 종목들] — [나간 몫이 서는 표] 다. 고객이 바로 할 일
  //   (다시 팔 종목)이 머리 옆에 붙어 있어야 해서 이 절을 뒤에 둔다.
  const sections = [head]
  if (lines.length) sections.push(lines.join(' / '))
  if (p.okCount > 0) sections.push(bridgeMarketOrdersAcceptedText(p.okCount))
  return {
    body: sections.join(' — '),
    warning: warnings.length ? warnings.join(' / ') : null,
  }
}

/** 상자에 마우스를 올렸을 때(title) 보일 **전문** — 갈라도 사라지는 글자는 없다. */
export function quickActionFullText(parts: QuickActionResultParts): string {
  return [parts.body, parts.warning].filter(Boolean).join(' ')
}
