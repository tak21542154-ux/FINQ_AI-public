/**
 * manualOrderFailText — 브리지 직결 **수동 주문이 실패했을 때의 사유** 문구.
 *
 * ★왜 있나 — 지어낸 문제가 아니다★
 * `StrategyPanel.tsx` 의 세 버튼(수동 매수·분할매도·강제손절)은 실패하면 전부
 * 이렇게만 말했다:
 *   `매수 실패 — 증권사 연결을 확인해주세요`
 *   `매도 실패 — 증권사 연결을 확인해주세요`
 *   `손절 실패 — 증권사 연결을 확인해주세요`
 * 그런데 이 토스트에 **실제로 도달하는 갈래는 넷**이고, 그중 「연결을 확인」이
 * 맞는 것은 하나뿐이다. 코드를 쓰기 전에 세었다.
 *
 * ⓐ 브리지가 HTTP 200 으로 `{ok:false, error:"not connected"}` 를 준다
 *    (`bridge_server.py:978` — 키움 OPEN API 로그인이 안 된 상태).
 *    → 「연결」이 맞다. 단 **브리지는 떠 있다** — 확인할 곳은 키움 로그인이다.
 * ⓑ 키움 OCX 가 주문을 거절했다. `order_sell`/`order_buy`(`bridge_server.py:741`·
 *    `:714`)는 `{ok: ret === 0, result: ret, ...}` 를 준다 — `ret` 이 음수면
 *    **SendOrder 가 거절**한 것이다. 연결 문제가 아닌데 연결을 확인하라고 했다.
 * ⓒ 브리지가 non-2xx 로 거절했다(`code, qty 필수` · `qty must be > 0` · 파라미터
 *    오류 400 · 서버 오류 500). `post()`(`api/bridge.ts:105`)가
 *    `Error("/order/sell → 400")` 을 던지는데 호출부의 `.catch(() => null)` 이
 *    **그 상태코드를 버린다.**
 * ⓓ 5초 안에 응답이 없다(`bridgeFetch`, `api/bridge.ts:83`).
 *    ★이건 실패가 아니라 **모름**이다★ 주문 요청은 이미 나갔고 브리지가 늦게
 *    답했을 수 있다 — 즉 **접수됐을 수도 있다.** 그런데 화면은 「실패」라고
 *    단정했다. 그 말을 믿고 다시 누르면 **이중 주문**이 된다(§178 정직 —
 *    모르는 것을 안다고 말하지 않는다).
 * ⓔ 브리지가 200 으로 `{ok:false, error:"debounce timeout"}` 를 준다
 *    (`bridge_server.py:906`·`:931`). ★이것도 실패가 아니라 **모름**이다★
 *    자세한 실측은 아래 `MERGED_WITH_PENDING` 주석에 적었다.
 *
 * ★이 파일은 주문을 만들지 않는다★ 여기는 **문구만** 만든다.
 * `code`·`qty`·`order_type`·`price` 와 `orderBuy`/`orderSell` 호출, 그리고
 * 버튼을 거는 조건은 호출부 그대로다(가드는 실행 경로라 승인 대기 — 조각 ㋔²¹ ①).
 */

import type { OrderResult } from '../api/bridge'
import { ORDER_LIST_TAB_LABEL } from './orderListState'

/**
 * 어느 버튼이 실패했나 — 문장 첫머리만 달라진다.
 *
 * `sell`·`cancel` 은 조각 ㋔²³ 에서 더했다. 같은 브리지 갈래 넷을 쓰는 자리가
 * `StrategyPanel` 말고도 둘 더 있었다 — 국내주식 **주문 본진**(`OrderPanel`,
 * 일반 매도)과 미체결 **주문취소**(`PortfolioPanel`).
 */
/**
 * `modify` 는 2026-09-07 조각(BACKLOG ⓡ-1)에서 더했다. PC 미체결 표에 [정정] 이
 * 생기면서 같은 브리지 갈래 넷(`/order/modify`)을 쓰는 자리가 하나 늘었다.
 */
export type ManualOrderKind = 'buy' | 'sell' | 'half' | 'all' | 'cancel' | 'modify'

/**
 * ★접수 갈래도 이 라벨을 쓴다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ¹)★ 같은 브리지 주문의
 * 성공 문구(`bridgeOrderAcceptedText`)가 「매수/매도」 를 따로 지으면, 첫머리가 실패
 * 문구와 갈린 채 한 화면에 나란히 뜬다. 그래서 여기 한 벌을 내보낸다 — 값은 0줄
 * 바뀌지 않았고 이 파일 안의 쓰임도 그대로다.
 */
export const MANUAL_ORDER_KIND_LABEL: Record<ManualOrderKind, string> = {
  buy: '매수',
  sell: '매도',
  half: '분할매도',
  all: '강제손절',
  cancel: '주문 취소',
  modify: '주문 정정',
}

/**
 * ⓓ(모름)일 때 **어디를 먼저 보라고 할 것인가.**
 * 취소는 체결내역이 아니라 미체결 목록을 봐야 한다 — 취소가 접수됐다면 그 줄이
 * 사라진다. 체결내역을 보라고 하면 고객이 확인할 수 없는 곳을 보게 된다.
 *
 * ★주문 넷도 같은 병이었다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ · 소스로 셌다)★
 * 이 넷(`buy`·`sell`·`half`·`all`)은 전부 **키움 OCX 브리지 국내주식** 주문이다
 * (`OrderPanel` 브리지 갈래 · `QuickActions` · `StrategyPanel`). 그런데 «모름» 갈래가
 * 가리키는 곳은 「체결내역」 **하나뿐**이었다. 접수는 됐는데 아직 체결이
 * 안 된 주문은 그 표에 **한 줄도 안 선다** — 거기 서 있는 것은 같은 화면의
 * 「미체결」 표다(`PortfolioPanel` 탭 · `orderListState` 의 실측 — 그 표를 채우는
 * `setOrders` 호출부가 **둘 다 키움 브리지**라 이 주문이 거기 실제로 적힌다).
 * 즉 고객은 「다시 누르기 전에 체결내역을 확인하라」를 읽고 체결 탭으로 가서
 * 「당일 체결내역이 없습니다」를 보고 **같은 주문을 한 번 더 낸다** — 실자금 이중주문이다.
 * ★새 낱말을 안 지었다★ 표 이름은 화면이 그리는 그 값(`ORDER_LIST_TAB_LABEL`)이고,
 * 둘을 이어 적는 모양은 백엔드 꼬리(`ORDER_UNKNOWN_TAIL` — 「미체결 목록과
 * 체결내역」)와 같다.
 */
/**
 * ★표 이름을 이 파일이 짓지 않는다(2026-09-19 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²)★
 * 여기서 가리키는 두 표는 **같은 화면의 탭**(`PortfolioPanel` 의 `tabs`)이다.
 * 그 탭이 화면에 그리는 글자는 「미체결」·「체결」 인데 이 파일은 「미체결 주문
 * 목록과 체결내역」 이라는 **제 낱말**을 갖고 있었다 — 고객은 그 이름의 표를 찾다가
 * 못 찾는다. 게다가 **같은 주문의 접수 문구**(`bridgeOrderAcceptedText`)는 이미
 * `ORDER_LIST_TAB_LABEL` 을 써서 「미체결」 표·「체결」 표라고 부르고 있어, 한 화면의
 * 성공과 실패가 같은 두 표를 **다른 이름**으로 가리켰다.
 * 이제 탭을 그리는 곳과 **같은 한 벌**을 쓴다(탭 이름을 고친 날 문구도 같이 따라간다).
 */
const PENDING_TABLE = `「${ORDER_LIST_TAB_LABEL.pending}」 표`
const PENDING_AND_FILLED_TABLES = `${PENDING_TABLE}와 「${ORDER_LIST_TAB_LABEL.filled}」 표`

const KIND_WHERE: Record<ManualOrderKind, string> = {
  buy: PENDING_AND_FILLED_TABLES,
  sell: PENDING_AND_FILLED_TABLES,
  half: PENDING_AND_FILLED_TABLES,
  all: PENDING_AND_FILLED_TABLES,
  // 정정도 체결 표가 아니라 미체결 표를 봐야 한다 — 정정이 접수됐다면 그 줄의
  // 주문가가 바뀌어 있다.
  cancel: PENDING_TABLE,
  modify: PENDING_TABLE,
}

/** 브리지가 거절했을 때 「무슨 요청」이라고 부를 것인가. */
const REQUEST_WORD: Record<ManualOrderKind, string> = {
  buy: '주문',
  sell: '주문',
  half: '주문',
  all: '주문',
  cancel: '취소',
  modify: '정정',
}

/**
 * 키움 OCX `SendOrder` 반환값 중 **뜻이 확실한 것만** 적는다.
 * 모르는 코드에 뜻을 지어 붙이지 않는다(§178) — 번호만 그대로 보여 준다.
 */
const SEND_ORDER_REASON: Record<number, string> = {
  [-300]: '입력값 오류',
  // ★-301 은 «어디에» 등록하는지를 말해야 쓸모가 있다(§178 · 2026-09-27)★
  //   종전 문구는 사실만 적고 끝냈다 — 「계좌 비밀번호가 등록돼 있지 않습니다」.
  //   그런데 이 앱은 연결 단계(`components/login/Step3AccountPwd.tsx`)에서
  //   **계좌비밀번호 4자리를 직접 받아 「저장 완료!」까지 띄운다.** 그래서 이 토스트를
  //   본 고객은 「나는 등록했는데?」가 되고, 다시 넣어 봐도 -301 이 그대로 난다.
  //   ★두 사실을 소스로 셌다(추측 0건)★
  //   ⑴ 그 4자리는 키움으로 **안 간다.** `localStorage['alpha_acct_<계좌>']` 에
  //      적히는데 그 열쇠를 **읽는 자리가 0곳**이고(`git grep alpha_acct_` — 쓰는
  //      한 곳뿐), 브리지 클라이언트(`api/bridge.ts`)에는 비밀번호 인자가 **0개**다.
  //   ⑵ 브리지는 키움 TR 에 **빈 비밀번호**를 보낸다
  //      (`broker_bridge/bridge_server.py` — `"비밀번호": ""` ·
  //      `"비밀번호입력매체구분": "00"`). 즉 키움이 보는 계좌비밀번호는
  //      **키움 OpenAPI+ 쪽에 등록된 것**이고, 우리가 실어 보내는 값이 아니다.
  //   ★그래서 «어디»만 더한다★ 낱말은 이 저장소가 이미 쓰는 그것이다
  //   (「키움 OpenAPI+」 — `lib/ocxSetup.ts`·`lib/brokerSupport.ts`·`EnvSettingsModal`).
  //   등록 창의 생김새는 **안 적는다** — 눈으로 못 쟀다(§178).
  [-301]: '계좌 비밀번호가 키움 OpenAPI+ 에 등록돼 있지 않습니다 — 키움 OpenAPI+ 에서 계좌비밀번호를 등록해주세요(이 앱 연결 단계에서 입력한 4자리는 키움으로 전달되지 않습니다)',
  [-302]: '타인 계좌로는 주문할 수 없습니다',
  [-307]: '주문 전송 실패',
  [-308]: '주문 전송 과부하 — 잠시 뒤 다시 시도해주세요',
  [-340]: '계좌 정보가 없습니다',
  [-500]: '종목코드가 없습니다',
}

/** 브리지가 200 으로 준 `error` 중 뜻이 확실한 것. 나머지는 원문을 그대로 보여 준다. */
const BRIDGE_ERROR_REASON: Record<string, string> = {
  'not connected': '키움 브리지는 떠 있지만 키움 OPEN API 에 로그인돼 있지 않습니다 — 브리지 창에서 로그인을 확인해주세요',
  'mock — no real order': '브리지가 mock 모드로 실행 중이라 실제 주문을 내지 않았습니다 — 브리지를 실계좌 모드로 다시 켜주세요',
}

/**
 * ⓔ **직전 동일 주문과 합쳐졌는데 그 주문이 안 끝났다** — 이것도 «실패»가 아니라 «모름»이다.
 *
 * ★실측(`broker_bridge/bridge_server.py`)★ 추측 0건, 소스로 셌다.
 * · `order_buy`(:898)·`order_sell`(:924)만 `_order_debouncer` 를 지난다. 같은
 *   `side:code:qty:price:type` 요청이 **100ms 안에** 또 오면 뒤엣것은 SendOrder 를
 *   **부르지 않고** 앞 요청의 결과를 기다린다(`RequestDebouncer.get_or_wait`).
 * · 앞 요청이 1초 안에 안 끝나면 `{ok:false, error:"debounce timeout"}` 를 준다
 *   (`:906`·`:931`). 앞 요청은 그때도 **여전히 돌고 있다** — `SendOrder` 는 이미
 *   나갔을 수 있다. 즉 **주문이 접수됐을 수 있다.**
 * · `order_modify`(:942)·`order_cancel`(:956)은 이 디바운서를 안 지난다 —
 *   오늘 이 갈래에 닿는 kind 는 `buy`·`sell`·`half`·`all` 뿐이다.
 *
 * 그런데 종전 문구는 `${label} 실패 — …` 로 조립돼 **「실패」라고 단정**했고,
 * 문장에 「알 수 없습니다」가 없어 `orderResultParts` 의 `UNKNOWN_MARK` 빗장이 막아
 * 「먼저 확인하라」 한 줄이 **강조되지도 않았다**. 직전 주문이 아직 도는 중이라
 * 이중주문 위험이 가장 큰 갈래인데 화면이 가장 약하게 말하고 있었다(§178).
 */
const MERGED_WITH_PENDING = 'debounce timeout'

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  return ''
}

/**
 * 응답을 기다리다 시간이 다 된 갈래인가.
 *
 * `bridgeFetch` 는 이 경우에만 「응답하지 않았습니다」를 담아 던진다.
 * 여기만 **「실패」라고 말하지 않는다** — 접수됐을 수 있다.
 */
function isTimeout(error: unknown): boolean {
  return messageOf(error).includes('응답하지 않았습니다')
}

/** `post()` 가 던진 `"/order/sell → 400"` 에서 상태코드를 되찾는다. 없으면 `null`. */
function httpStatusOf(error: unknown): number | null {
  const m = /→\s*(\d{3})\s*$/.exec(messageOf(error))
  return m ? Number(m[1]) : null
}

/**
 * 「접수됐는지 모른다」 회에 **다시 누르기 전에 무엇을 확인하라**고 할 것인가.
 *
 * ⓓ(응답 없음)와 ⓔ(직전 주문과 합쳐짐)는 앞부분(무슨 일이 있었나)만 다르고 이 한
 * 문장은 같다. 문구를 새로 만들지 않으려고 ⓓ 가 쓰던 글자를 그대로 뽑았다 —
 * 한 글자도 바뀌지 않는다(테스트가 못박는다).
 *
 * 이 문장이 `orderResultParts` 의 «행동» 절이다. 앞부분에 「알 수 없습니다」가 있어야
 * `UNKNOWN_MARK` 빗장을 지난다 — 부르는 쪽이 그 책임을 진다.
 */
function checkFirstClause(kind: ManualOrderKind): string {
  const where = KIND_WHERE[kind]
  if (kind === 'cancel') return `${where}에 그 주문이 남아 있는지 먼저 확인해주세요(이미 취소됐을 수 있습니다)`
  if (kind === 'modify') return `${where}에서 주문가가 바뀌었는지 먼저 확인해주세요(이미 정정됐을 수 있습니다)`
  return `다시 누르기 전에 ${where}를 먼저 확인해주세요(이중 주문이 될 수 있습니다)`
}

/**
 * 「접수됐는지 모른다」 회의 한 문장 — ⓓ(응답 없음)·ⓕ(연결 끊김)·ⓔ(직전 주문과 합쳐짐)가
 * 같은 꼴로 말한다. **무슨 일이 있었나**(`what`)만 부르는 쪽이 대고, 나머지는 여기 한 벌이다.
 *
 * ★뽑아낸 것이지 새로 지은 것이 아니다★ 아래 세 줄은 ⓓ 가 쓰던 글자 그대로다
 * (시험이 한 글자까지 못박는다). 취소·정정은 「접수됐는지」를 각자의 낱말로 묻는다.
 */
function unknownOutcomeText(kind: ManualOrderKind, what: string): string {
  const label = MANUAL_ORDER_KIND_LABEL[kind]
  if (kind === 'cancel') return `${label} 요청${what} — 취소가 접수됐는지 알 수 없습니다. ${checkFirstClause(kind)}`
  if (kind === 'modify') return `${label} 요청${what} — 정정이 접수됐는지 알 수 없습니다. ${checkFirstClause(kind)}`
  return `${label} 주문${what} — 실패인지 접수인지 알 수 없습니다. ${checkFirstClause(kind)}`
}

/**
 * 실패 토스트에 띄울 문구.
 *
 * @param result 브리지가 **응답한** 경우의 본문. 던져졌으면 `null`.
 * @param error  던져진 경우의 예외. 응답이 왔으면 `undefined`.
 */
export function manualOrderFailText(p: {
  kind: ManualOrderKind
  result: OrderResult | null
  error?: unknown
}): string {
  const label = MANUAL_ORDER_KIND_LABEL[p.kind]

  // ⓓ 모름 — 접수됐을 수 있다. 「실패」라고 단정하지 않는다.
  // ★정정도 「실패」라고 단정하지 않는다★ 접수됐는데 다시 누르면 **두 번 정정**이
  //   되고, 키움은 그때 원주문번호가 이미 바뀌어 있어 무슨 일이 났는지 더 알기 어렵다.
  if (p.result === null && isTimeout(p.error)) {
    return unknownOutcomeText(p.kind, '의 응답이 오지 않았습니다')
  }

  // ⓒ 브리지가 요청 자체를 거절/오류로 끝냈다. 연결 문제가 아니다.
  const status = p.result === null ? httpStatusOf(p.error) : null
  if (status !== null) {
    const what = status >= 500
      ? '브리지 내부 오류'
      : `브리지가 ${REQUEST_WORD[p.kind]} 요청을 거절했습니다`
    return `${label} 실패 — ${what}(HTTP ${status}). 연결 문제가 아닙니다`
  }

  // ⓕ 응답을 온전히 못 받았다 — ★이것도 «실패»가 아니라 «모름»이다★
  //   (2026-09-24 · 조각 ᵈʳᵛ-a³ᵃ · 실제 Chromium 으로 쟀다 · 추측 0건)
  //   종전 이 자리는 「매수 실패 — 키움 브리지에 닿지 못했습니다. 브리지가 실행
  //   중인지 확인해주세요」라고 **단정**했고, 이 갈래에만 이중주문을 막는 한 줄이
  //   없었다. 그런데 이 자리에 오는 예외는 거의 전부 `TypeError: Failed to fetch`
  //   하나이고, 그 글자로는 **주문이 나갔는지 알 수 없다.**
  //   ★어떻게 쟀나★ Electron 31 렌더러(앱이 실제로 쓰는 그 fetch)로 같은 출처에
  //   POST 를 보내며 서버 쪽을 셋으로 갈라 봤다:
  //     · 본문을 끝까지 읽은 뒤 끊김(= 브리지가 주문을 받은 뒤)  → `TypeError: Failed to fetch`
  //     · 200 을 주다 본문이 끊김(= SendOrder 뒤 답하다 끊김)     → `TypeError: Failed to fetch`
  //     · 연결 거부(= 브리지가 안 떠 있다 · 주문이 안 나갔다)      → `TypeError: Failed to fetch`
  //   **셋이 글자까지 같다.** 즉 「닿지 못했다」는 셋 중 하나일 뿐인데 그것으로 못 박고
  //   있었다. 폰은 같은 뿌리를 2026-09-18 에 이미 닫았다(`orderResultWarning.orderNetworkFailText`).
  //   ★브리지 안내를 버리지 않는다★ 가장 흔한 까닭(브리지가 꺼져 있다)은 괄호로
  //   남기되 «그렇다»고 말하지 않는다(§178).
  //   ★새 어휘는 0줄이다★ 뒷 문장은 ⓓ·ⓔ 가 쓰는 그 한 벌(`unknownOutcomeText`)이다.
  if (p.result === null) {
    return unknownOutcomeText(p.kind, '을 보내다 키움 브리지와 연결이 끊겼습니다(브리지가 꺼져 있었을 수 있습니다)')
  }

  // ⓔ 직전 동일 주문과 합쳐졌고 그 주문이 아직 안 끝났다 — 「실패」가 아니라 «모름»이다.
  //    여기만 `실패 — …` 조립을 타지 않는다(위 `MERGED_WITH_PENDING` 주석의 실측).
  const raw = (p.result.error ?? '').trim()
  if (raw === MERGED_WITH_PENDING) {
    return `${label} 요청이 직전 동일 주문과 하나로 합쳐졌는데 그 주문이 아직 끝나지 않았습니다 — 접수됐는지 알 수 없습니다. ${checkFirstClause(p.kind)}`
  }

  // ⓐ 브리지가 사유를 말해 줬다.
  if (raw) {
    return `${label} 실패 — ${BRIDGE_ERROR_REASON[raw] ?? raw}`
  }

  // ⓑ 키움 OCX 가 거절했다.
  const ret = p.result.result
  if (typeof ret === 'number' && ret !== 0) {
    const why = SEND_ORDER_REASON[ret]
    return why
      ? `${label} 실패 — 키움이 주문을 거절했습니다: ${why} (코드 ${ret})`
      : `${label} 실패 — 키움이 주문을 거절했습니다(코드 ${ret}). 연결 문제가 아닙니다`
  }

  // 응답은 왔는데 사유가 비어 있다 — 지어내지 않는다(§178).
  return `${label} 실패 — 브리지가 사유를 주지 않았습니다. ${KIND_WHERE[p.kind]}를 확인해주세요`
}
