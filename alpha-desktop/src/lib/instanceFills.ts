/**
 * instanceFills — 「체결」 탭이 «예약매매가 낸 체결» 을 그 자리에서 보여 주는 한 벌 (순수).
 *
 * ★왜 있나(2026-09-18 · 소스로 셌다 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ)★
 * 「체결」 탭을 채우는 것은 키움 OCX 브리지 **당일** 국내주식 체결내역 한 벌이다
 * (`setOrders` 호출부 두 곳 — `useBridgePortfolio.ts` · `useBridgeWS.ts`). 그래서
 * 코인·해외주식·파생 체결은 **구조적으로 한 줄도** 담기지 않고, 표는 그 사실을
 * 꼬리에 정직하게 적어 두었을 뿐(`ORDER_LIST_SCOPE_NOTE`) 「어디서 보라」는 말이
 * 없는 막다른 골목이었다 — 형제 탭 「미체결」 이 앞 회차(`f6327c94a`)에서 닫은
 * 것과 **같은 골목**이다.
 *
 * ★BACKLOG 가 「서버에 그 라우트가 0개」 라 적은 것은 세는 자리가 좁았다★ 그 항목은
 * `/{instance_id}` **아래**만 셌는데, 체결을 주는 라우트는 그 아래가 아니라
 * `GET /api/instances/fills/recent`(`app/api/routes/instances.py:423`)에 있다 —
 * 체결 토스트(`FillToast`)가 **이미 쓰고 있는** 바로 그 라우트다. 백엔드 **0줄**로
 * 이 칸을 세울 수 있다.
 *
 * ★무엇이 담기는지 한 글자도 넘겨 말하지 않는다(§178)★ 그 라우트가 읽는 것은
 * `ScheduledStrategy` 의 진입·청산 체결 컬럼**뿐**이다. 고객이 손으로 낸 주문
 * (`placeInstanceOrder`)은 **거기에 없다.**
 *
 * ★코인 봇 청산은 이제 함께 담는다(2026-09-18 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ²)★ 그 체결은
 * `SniperBotTrade` 에 남아 있었는데 이 라우트가 그 표를 안 읽었다 — 봇만 켠 고객에게
 * 이 칸은 늘 「0건」 이었다. 라우트에 `include_bot` 을 두고 **이 칸만** 달라고 한다
 * (체결 토스트는 종전 그대로다). 그래서 칸 이름도 「전략·봇 체결」 로 다시 정했다 —
 * 그래도 「체결 전부」 라고는 부르지 않는다. 손으로 낸 주문이 여전히 빠져 있고,
 * 고객이 없는 줄을 「안 나갔다」 로 읽으면 그 오독이 곧 실자금 이중주문이다.
 *
 * ★창도 밝힌다★ 라우트의 `limit`(기본 50)은 **계좌를 가리지 않고** 전체 체결에
 * 걸린 뒤 잘린다. 즉 이 칸이 세는 건수는 「이 계좌의 전부」 가 아니라 「최근 50건
 * 안에 있는 이 계좌의 것」 이다. 그 말을 꼬리에 그대로 적는다.
 */
import { apiErrorText } from './apiErrorText'
import { isSameKstDay, kstTimeLabel, scheduledFailAtLabel } from './scheduledFailAt'
import type { RecentFill } from '../api/backend'

/** 라우트 기본 `limit` — `fetchRecentFills` 는 이 값을 덮어쓰지 않는다. */
export const INSTANCE_FILLS_LIMIT = 50

/**
 * 칸 제목 — 「체결」 표(브리지 장부)와 다른 장부임을 제목에서 가른다.
 *
 * ★이름을 다시 정했다(2026-09-18 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ²)★ 이 칸은 이제 코인 봇
 * (WILD_SNIPER) 청산도 담는다. 「예약매매 체결」 이라고 둔 채 봇 줄을 넣으면
 * 제목이 곧 거짓말이 된다 — 그래서 **두 장부를 한 이름으로** 부른다.
 */
export const INSTANCE_FILLS_TITLE = '전략·봇 체결'

/**
 * 꼬리말 — 이 칸에 **무엇이 없는지**를 먼저 말한다. 없는 줄을 「안 나갔다」로 읽는
 * 것을 막는 문장이라, 건수가 0건이든 아니든 늘 함께 선다.
 *
 * ★남은 구멍은 **손으로 낸 주문** 하나다★ `placeInstanceOrder` 는 `Order` 행도
 * `ScheduledStrategy` 행도 안 남겨 이 제품 안 어느 장부에도 없다(`ᶜᵖⁿ-b²`).
 * 그 사실을 계속 적어 둔다 — 없는 줄을 「안 나갔다」로 읽는 것을 막는 말이다.
 */
export const INSTANCE_FILLS_SCOPE_NOTE =
  `예약매매(전략)와 코인 봇이 낸 체결입니다 — 손으로 낸 주문은 이 칸에 없습니다. `
  + `최근 체결 ${INSTANCE_FILLS_LIMIT}건 중 이 계좌의 것을 봅니다.`

/** 조회해서 «이 계좌 것이 없었다» 는 회. 「체결이 없다」가 아니라 창을 함께 말한다. */
export const INSTANCE_FILLS_EMPTY =
  `최근 체결 ${INSTANCE_FILLS_LIMIT}건 안에 이 계좌의 전략·봇 체결이 없습니다.`

export type InstanceFillsState =
  /** 물어볼 자리가 아니다(로그인 전 · 백엔드 id 없는 로컬 계좌) — 0픽셀. */
  | { kind: 'idle' }
  | { kind: 'loading' }
  /** 물어봐서 받은 목록(0건 포함). */
  | { kind: 'list'; rows: RecentFill[] }
  /** 못 물어봤다 — 사유를 문장으로 쥔다. 「없다」와 절대 뭉치지 않는다(§178). */
  | { kind: 'unknown'; note: string }

/**
 * 이 계좌에 물어볼 수 있는가.
 *
 * ★자산군으로 가르지 않는다★ 「미체결」 칸(`instanceOpenOrdersAskable`)은 어댑터에
 * 조회 메서드가 있는 자산군만 물었지만, 이 라우트는 **DB 컬럼을 읽을 뿐**이라
 * 어댑터를 타지 않는다 — 국내주식이든 코인이든 예약매매가 체결됐으면 담긴다.
 * 그러니 여기서 자산군을 가르면 **있는 줄을 숨기는** 쪽으로 틀린다.
 */
export function instanceFillsAskable(
  backendId: number | null | undefined,
  authed: boolean,
): boolean {
  return authed && typeof backendId === 'number' && backendId > 0
}

/** 최신이 위로. `ts` 는 ISO8601 문자열이라 사전순 비교가 곧 시각순이다. */
function newestFirst(a: RecentFill, b: RecentFill): number {
  return (b.ts || '').localeCompare(a.ts || '')
}

/**
 * 응답 → 이 계좌의 줄만. **거른 결과가 0건이어도 `list`** 다 — 물어본 회이기
 * 때문이다. 응답 자체가 없거나 모양이 아니면 `unknown`(못 물어봤다).
 */
export function instanceFillsState(
  resp: { fills?: RecentFill[] | null } | null | undefined,
  backendId: number | null | undefined,
): InstanceFillsState {
  if (!resp || !Array.isArray(resp.fills)) {
    return { kind: 'unknown', note: instanceFillsReasonNote(null) }
  }
  if (typeof backendId !== 'number') return { kind: 'idle' }
  const rows = resp.fills
    .filter((f) => f && f.instance_id === backendId)
    .slice()
    .sort(newestFirst)
  return { kind: 'list', rows }
}

/** 못 물어본 회의 문장. 사유를 아는 만큼만 적는다. */
export function instanceFillsReasonNote(reason: string | null | undefined): string {
  const r = (reason || '').trim()
  const tail = r ? ` (${r})` : ''
  return `최근 체결을 불러오지 못했습니다 — 체결이 없다는 뜻이 아닙니다.${tail}`
}

/**
 * **던져진 예외** → 고객이 읽을 한 문장 (2026-09-19 조각 ᵝ¹ᵅ¹ᵃ · 형제 칸과 같은 한 벌).
 *
 * ★지어낸 문제가 아니다★ `PortfolioPanel` 의 「체결」 탭은 `catch` 에서
 * `` instanceFillsReasonNote(`error: ${err.message}`) `` 를 불렀고, 그 함수는 사유를
 * **괄호에 그대로** 넣는다. `apiFetch` 가 던지는 말은 `<경로> → <상태코드>: <본문>`
 * 이라(`src/api/backend.ts:248`) 고객이 읽은 것은
 * 「… (error: /api/orders/recent-fills → 500: {"detail":"…"})」 였고, 서버에 닿지도
 * 못한 회는 「(error: Failed to fetch)」 라는 영어였다.
 *
 * 형제 칸 「미체결」 과 **같은 길**로 걷어낸다(`coinOpenOrders.openOrdersThrownNote`) —
 * 사유가 있으면 그 문장만, 없으면 사유 자리를 통째로 뺀다(§178).
 */
export function instanceFillsThrownNote(err: unknown): string {
  const reason = apiErrorText(err, '').trim()
  return instanceFillsReasonNote(null) + (reason ? ` ${reason}` : '')
}

/** 줄의 매수/매도 — 위 표(`PortfolioPanel` 「체결」)와 **같은 글자**를 쓴다. */
export function instanceFillSideLabel(side: string | null | undefined): '매수' | '매도' {
  return (side || '').trim().toLowerCase() === 'sell' ? '매도' : '매수'
}

/**
 * 체결 시각 표기 — 위 표의 `시간` 칸과 같은 자리에 선다. 오늘 것은 `HH:MM KST`,
 * 다른 날은 `MM/DD HH:MM KST`(이 칸은 브리지 표와 달리 **당일만이 아니다**).
 * 못 읽히는 값은 지어내지 않고 빈 문자열이다.
 *
 * ★KST 로 못 박는다(2026-09-25 · 소스로 셌다 · 추측 0건 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹)★
 * 종전에는 `new Date(ts).getHours()` 라 **기기 시간대**로 찍고 **시간대 표기는
 * 0글자**였다. 이 줄이 말하는 것은 「내 전략·봇이 **언제 체결됐는가**」이고, 그것은
 * 고객 PC 의 사정이 아니라 **한국거래소·거래소에서 일어난 일**이다. 기기 시간대가
 * KST 가 아닌 고객(해외 체류·기기 설정)은 장이 열리지도 않은 시각에 국내주식이
 * 체결된 것으로 읽었고, 표기가 없으니 **어긋난 줄도 몰랐다** — 증권사 앱의 체결
 * 내역과 맞춰 볼 수도 없었다. 게다가 같은 화면의 상태바 시계(`kstClockLabel`)와
 * 예약매매 카드의 점검 시각(`kstTimeLabel`)은 이미 KST 라 **한 화면에 두 시간대가
 * 섞여** 있었다.
 *
 * ★새 어휘를 0줄 지었다★ 내는 글자는 이 저장소가 이미 쓰는 두 꼴 그대로다 —
 * `kstTimeLabel`(`15:42 KST`) · `scheduledFailAtLabel`(`09/11 15:42 KST`).
 * 날짜를 가르는 잣대도 같은 한 벌이다(`isSameKstDay`) — 시각만 KST 로 옮기고
 * 「오늘인가」를 기기 날짜로 재면 자정 언저리에 섞인 답이 나온다.
 * 폰(`alpha-mobile/src/lib/instanceFills.ts`)도 같은 글자를 낸다.
 */
export function instanceFillTimeText(ts: string | null | undefined, now?: Date): string {
  const raw = (ts || '').trim()
  if (!raw) return ''
  const hm = kstTimeLabel(raw)
  if (!hm) return ''
  return isSameKstDay(raw, now || new Date()) ? hm : scheduledFailAtLabel(raw)
}
