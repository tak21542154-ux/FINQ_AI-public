/**
 * stockBalanceLink — 주식 계좌도 「이 금액이 지금 값인가」를 말하게 하는 한 벌.
 *
 * ★왜 있나(2026-09-07 조각 ⓒ-2⁗ · BACKLOG 「실계좌 매매 최종 검증」 — 소스 실측)★
 * 조각 ⓒ-2″·ⓒ-2‴ 가 **코인 계좌**에만 「지난 스냅샷이 서 있다」는 `⚠` 를 달았다.
 * 그 판정(`instanceStaleLinkNote`)은 첫 줄이 `if (!input.isCoin) return null` 이라
 * 국내주식·해외주식 계좌는 **아무 말도 하지 않았다.** 백로그가 그 자리를
 * 「READ-ONLY 확인 경로가 백엔드에 0건」이라 적어 뒀는데, 지금은 있다 —
 * `GET /api/instances/{id}/stock-balance`(`app/api/routes/instances.py:913`).
 *
 * 그래서 지금 고객에게 벌어지는 일:
 *  · 전략을 켜 둔 채 증권사 세션이 끊긴다(한투 토큰 만료·앱키 재발급·IP 허용 변경,
 *    키움 OCX 는 **영웅문/브리지 배치가 꺼지면** 그대로 끊긴다).
 *  · 인스턴스는 `running` 이라 화면 상태는 「실행중」이고, '평가금액' 칸에는
 *    마지막으로 받았던 스냅샷 숫자가 **그대로 서 있다.**
 *  · 화면 어디에도 한 마디가 없다. 고객은 계좌가 지금도 붙어 있다고 읽고,
 *    주문이 전부 실패하고 나서야 브리지를 의심한다(§178 — 지난 값을 지금 값처럼).
 *
 * ★코인 갈래의 규칙을 그대로 옮기지 않았다★ 두 라우트는 답하는 범위가 다르다.
 *  · `crypto-balance` 는 저장된 키로 **임시 어댑터를 열어** 중지된 계좌도 답한다.
 *  · `stock-balance` 는 **가동 중인 런타임 broker** 만 읽는다 — 중지된 계좌는
 *    `not_running` 이다. 그것은 장애가 아니라 «안 돌고 있다»는 사실이고, 거기에
 *    「지금 값이 아닙니다」를 붙이면 **없는 장애를 만든다.** 그래서 침묵한다.
 */
import { brokerAssetClass, isCoinAssetClass, type AssetClass } from '../types'
import { customerReasonTail } from './serverErrorReason'

/** 그 라우트가 **실제로 답하는** 자산군인가 — 코인 갈래는 `use_crypto_balance` 로 되돌린다. */
export function hasStockBalanceRoute(ac: AssetClass | undefined): boolean {
  return !isCoinAssetClass(ac)
}

/** 잔고를 물을 수 있는 최소 조건 — 자산군 + 백엔드 id (코인 쪽과 같은 모양). */
export type StockBalanceTarget = {
  backendId?: number | null
  assetClass?: AssetClass
  brokerType: string
  /** 스토어 상태. 이 라우트는 가동 중인 계좌만 답하므로 그때만 묻는다. */
  status?: string
}

/**
 * 잔고를 물을 인스턴스만 고른다.
 *
 * ★중지된 계좌에는 묻지 않는다★ 서버가 `not_running` 을 줄 것이 이미 정해져 있고,
 * 그 답으로 화면이 할 말도 없다 — 30초마다 얻는 것 없는 요청을 보내지 않는다
 * (저사양 PC·모바일 요금 둘 다 이 레인이 지켜 온 판단이다).
 *
 * `assetClass` 가 비어 있으면 브로커에서 추론한다(코인 쪽 `cryptoBalanceTargets`
 * 와 한 글자 같은 규칙 — 옛 행이 조용히 빠지지 않게).
 */
export function stockBalanceTargets<T extends StockBalanceTarget>(rows: T[]): T[] {
  return rows.filter(
    (r) =>
      r.backendId != null
      && r.status === 'running'
      && hasStockBalanceRoute(r.assetClass ?? brokerAssetClass(r.brokerType)),
  )
}

/** `stock-balance` 응답 중 이 판정이 읽는 부분. */
export type StockBalanceOutcome =
  /** 서버가 200 으로 준 사유(정상이면 `null`). */
  | { kind: 'server'; reason: string | null }
  /** 호출 자체가 던졌다 — 서버 사유를 못 받은 것이므로 지어내지 않는다. */
  | { kind: 'thrown' }

/**
 * 주식 갈래의 머리말. 코인 갈래(`STALE_LINK_HEAD`)와 **한 벌로 만들지 않았다** —
 * 그쪽은 「거래소」라 적고 이쪽은 증권사다. 말투는 그대로 맞춘다: 무엇을 보고
 * 있는지부터 말하고, '지금 붙어 있지 않다' 까지만 말한다.
 * ★'주문이 막혔다' 로 넓히지 않는다★ 잔고 조회가 막힌 것과 주문 권한은 다르다.
 */
export const STOCK_STALE_LINK_HEAD =
  '이 금액은 마지막으로 받은 계좌 스냅샷입니다 — 지금은 증권사 잔고를 읽지 못하고 있습니다 ·'

/**
 * 고객이 다음에 무엇을 하면 되는지.
 * ★계좌가 브리지(HTS)인지 OpenAPI 인지는 스토어에 없다★ `TradingInstance` 에
 * `connectionType` 이 없어(타입 실측) 여기서는 알 수 없다 — 그러니 한쪽으로
 * 단정하지 않고 **둘 다 확인할 곳**을 적는다. 모르는 것을 아는 척하지 않는다(§178).
 */
export const STOCK_STALE_LINK_WHAT_TO_DO =
  'HTS(영웅문 등)로 연결한 계좌는 HTS 와 실행_증권사.bat 이 둘 다 켜져 있는지, '
  + '앱키로 연결한 계좌는 앱키/시크릿과 IP 허용 설정을 확인해 주세요.'

/**
 * 증권사가 실제로 말한 한 줄 앞에 세우는 말. **폰과 같은 글자**를 쓴다
 * (`alpha-mobile/src/lib/connectCheck.rejectedDetail` 의 「거래소가 알려 온 사유: 」).
 * 같은 거절이 기기마다 다른 말로 서면 고객은 다른 일이 벌어진 줄 안다.
 */
export const STOCK_SAID_LABEL = '증권사가 알려 온 사유: '

/**
 * 「이 숫자가 지금 값인가」 — 가동 중인 주식 계좌인데 증권사가 잔고를 안 준다.
 *
 * @returns 붙일 말이 없으면 `null` — 그때 화면은 종전과 한 픽셀도 다르지 않다.
 */
export function stockStaleLinkNote(input: {
  isCoin: boolean
  /** 지금 칸에 찍히는 금액. 0 이하면 이 갈래가 아니다(그때는 `instanceAssetNote`). */
  shownAsset: number
  outcome?: StockBalanceOutcome | null
}): string | null {
  if (input.isCoin) return null
  if (!(input.shownAsset > 0)) return null
  const o = input.outcome
  if (!o) return null

  if (o.kind === 'server') {
    const reason = (o.reason || '').trim()
    // 정상 — 지금 읽고 있다.
    if (!reason) return null
    // ★장애가 아닌 사유는 침묵한다★ 중지된 계좌(`not_running`)와 갈래가 다른 계좌
    //   (`use_crypto_balance`)에 경고를 달면 없는 장애를 만든다.
    if (reason === 'not_running' || reason === 'use_crypto_balance') return null
    // 사유는 **해석하지 않고 뒤에** 붙인다 — 코인 갈래(`coinFailNote`)가 이미 정한
    // 순서다. 다만 `error: RuntimeError: EGW00123 …` 의 앞머리(예외 이름)는 고객에게
    // 뜻이 없어 지운다(`customerReasonTail` — 폰 `balanceRejectedSaid` 와 같은 꼴).
    // 꺼낼 원문이 없는 회는 사유 자리를 통째로 뺀다 — 지어내지 않는다(§178).
    const tail = customerReasonTail(reason, STOCK_SAID_LABEL)
    if (!tail) return `${STOCK_STALE_LINK_HEAD} ${STOCK_STALE_LINK_WHAT_TO_DO}`
    return `${STOCK_STALE_LINK_HEAD} ${STOCK_STALE_LINK_WHAT_TO_DO} · ${tail}`
  }

  // 던져진 예외 — 401(세션 만료)·타임아웃·서버 오류. 서버 사유가 없으므로 원문을
  // 지어내지 않고 「우리 서버에 못 물었다」까지만 말한다.
  return `${STOCK_STALE_LINK_HEAD} 핀큐AI 서버에 잔고를 물어보지 못했습니다 — 잠시 후 다시 확인해 주세요.`
}
