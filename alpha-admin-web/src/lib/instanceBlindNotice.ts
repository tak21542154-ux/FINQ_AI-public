/**
 * instanceBlindNotice — 「가동 중」 수 중 **주문이 한 건도 못 나가는** 계좌를 말한다 (순수)
 *
 * ★2026-09-10 실측(BACKLOG ⓖ-7)★ 백엔드는 어댑터가 없는 증권사로 만든 계좌라도
 * [시작] 을 받으면 `status="running"` 을 커밋한다(broker=None → 매매 0건).
 * 고객 화면은 이미 이 어긋남을 갈라 말한다 — PC `systemRunState`(`0e188f918`),
 * 폰 `systemTradingStatus`(`6492c80c0`). 운영자 화면만 `status==='running'` 하나로
 * 세고 있어, 고객이 「매매가 안 됩니다」 라고 문의해도 어드민에는 「실행중」 으로만
 * 보였다.
 *
 * ★판정은 서버가 한다★ 여기에 증권사 이름을 적지 않는다 — 백엔드에 어댑터가
 * 생기면 서버 값이 먼저 바뀌어야 하고, 화면이 제 목록을 들고 있으면 그때 거짓말이
 * 된다. 이 파일은 **서버가 준 수를 어떻게 말할지**만 정한다.
 *
 * ★모르면 아무 말도 하지 않는다(§178)★ 값을 안 주는 백엔드(필드가 생기기 전)에
 * 붙으면 `undefined` 다. 그때 0 으로 읽어 「어긋남 없음」이라 적으면 **어긋난 계좌가
 * 있는데 없다고 말하는** 셈이라, 숫자가 아니면 아무것도 그리지 않는다.
 */

export interface BlindNotice {
  /** 빨강으로 그릴 한 줄 — 「가동」인데 주문이 못 나가는 계좌가 있을 때만 */
  blindText?: string
  /** 회색으로 그릴 한 줄 — 증권사 값이 비어 판단하지 못한 계좌가 있을 때만 */
  unknownText?: string
}

const isCount = (n: unknown): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n >= 0

/**
 * 집계 한 벌을 문장으로. 할 말이 없으면 빈 객체다(0 일 때도 아무 말 안 한다 —
 * 「어긋남 0건」을 모든 화면에 달면 정작 어긋난 회가 묻힌다).
 */
export function blindNotice(
  runningBlindTotal: number | undefined | null,
  runningBrokerUnknownTotal?: number | undefined | null,
): BlindNotice {
  const out: BlindNotice = {}
  if (isCount(runningBlindTotal) && runningBlindTotal > 0) {
    out.blindText =
      `⛔ 이 중 ${runningBlindTotal}개는 매매 안 됨 — 붙을 증권사 어댑터가 없어 ` +
      `시세·잔고·주문이 한 건도 나가지 않습니다`
  }
  if (isCount(runningBrokerUnknownTotal) && runningBrokerUnknownTotal > 0) {
    out.unknownText =
      `증권사 값이 비어 판단하지 못한 가동 계좌 ${runningBrokerUnknownTotal}개 — ` +
      `«매매 안 됨이 없다» 는 뜻이 아닙니다`
  }
  return out
}

/** 자산군 카드 아래 짧은 꼬리 — 없으면 null(아무 말도 안 한다) */
export function blindBadge(count: number | undefined | null): string | null {
  if (!isCount(count) || count === 0) return null
  return `⛔ 매매 안 됨 ${count}`
}

/** 인스턴스 한 줄의 상태 꼬리표 — 서버가 «가동인데 못 나간다» 고 한 회만 */
export function rowBlindLabel(inst: {
  trading_blind?: boolean
  broker_adapter_missing?: boolean | null
}): string | null {
  if (inst.trading_blind === true) return '매매 안 됨'
  // 「가동」이 아닌 계좌는 굳이 여기서 말하지 않는다 — 멈춘 계좌는 주문이 없는 것이
  // 당연하고, 모든 줄에 꼬리표를 달면 정작 도는 줄이 묻힌다.
  return null
}
