/**
 * 상태바 장 상태 배지 — 무엇을 적을지 판정한다.
 *
 * ★왜 생겼나★ `StatusBar.getKstMarketState()` 는 **토·일만** 휴장으로 쳤다.
 * 평일 공휴일(설·추석·삼일절·어린이날…)에는 초록 점이 깜빡이며 `장중` 이라
 * 적혔고, 고객은 시장이 열린 줄 알고 주문이 왜 안 나가는지 찾았다.
 *
 * ★달력을 여기 베끼지 않는다★ 휴장일 진실원본은 백엔드
 * `services/market_holidays` 하나뿐이다(`GET /api/market/session`). 두 벌이 되면
 * 해가 바뀔 때 한쪽만 낡는다 — 그래서 이 파일은 **서버가 준 판정을 짧은 배지로
 * 옮기기만** 하고 스스로 휴장을 판단하지 않는다.
 *
 * ★못 받았을 때 조용히 단정하지 않는다(§178)★ 서버 판정이 없으면 종전처럼 PC
 * 시각으로 그리되, **그 사실을 툴팁에 밝힌다.** 지우면 아무것도 못 보고,
 * 밝히지 않으면 다시 거짓말이 된다.
 *
 * ★배지는 자산군을 따라간다★ 미국주식 인스턴스(`kis_us`·`alpaca`)에서 KRX 장 상태를
 * 적으면 그쪽 장이 열렸는지를 정반대로 말한다 — 우리 낮에 미국장은 닫혀 있다.
 * 그래서 `market` 을 받는다. 두 가지가 함께 달라진다:
 *   ① 서버에 물을 자산군(`GET /api/market/session?market=…`) — 부르는 쪽 몫이다.
 *   ② **PC 폴백을 쓸 수 있는가** — `LocalMarketState` 는 KRX 시간표(09:00~15:30·
 *      시간외 16~18시)로만 계산된 값이라 **미국장에는 근거가 0 이다.** 그때는
 *      종전 문구를 그대로 옮기지 않고 '확인 불가' 라고 적는다. 모르는 것을
 *      아는 척하는 쪽이 지우는 쪽보다 나쁘다(§178).
 *   ③ 지수(KOSPI/KOSDAQ)는 이 파일이 다루지 않는다 — 상태바가 따로 그린다.
 *      배지에 시장 이름을 앞에 붙이는 이유가 이것이다. 지수 옆에 이름 없는
 *      `장중` 이 서 있으면 고객은 그것을 KRX 로 읽는다.
 */

/** `GET /api/market/session` 응답 중 배지가 쓰는 부분. */
export interface MarketSessionInfo {
  is_open: boolean
  /** 서버가 만든 문구. 예 "휴장 — 삼일절 대체공휴일 (다음 개장 03/03 09:00)" */
  label: string
  next_open?: string | null
  schedule?: string
  /** 달력이 담지 못하는 것(임시공휴일 등). 서버가 스스로 붙인 단서다. */
  caveat?: string
}

/**
 * 배지가 말하는 시장. `GET /api/market/session?market=` 에 그대로 쓰는 값이다.
 * 코인(24시간)은 이 배지를 그리지 않으므로 여기 없다.
 */
export type BadgeMarket = 'kr_stock' | 'us_stock' | 'kr_futures' | 'kr_options'

/**
 * 배지 앞에 붙는 시장 이름. KRX 주식은 상태바의 기본이라 붙이지 않는다.
 * ★국내 선물·옵션은 이름을 붙인다★ 그 시간표는 주식과 **15분 다르다**(~15:45).
 * 이름 없는 `장중` 이 KOSPI/KOSDAQ 지수 옆에 서면 고객은 그것을 주식으로 읽는다.
 */
const MARKET_NAME: Record<BadgeMarket, string> = {
  kr_stock: '',
  us_stock: '미국장',
  kr_futures: '선물',
  kr_options: '옵션',
}

/** PC 시각만으로 낸 종전 판정(`StatusBar.getKstMarketState()`). **KRX 시간표다.** */
export interface LocalMarketState {
  state: 'regular' | 'after' | 'closed'
  label: string
  color: 'profit' | 'loss' | 'muted'
}

export interface MarketBadgeView {
  label: string
  color: 'profit' | 'loss' | 'muted'
  /** 배지에 다는 툴팁. 근거·시간표·단서를 여기에 모은다. */
  title: string
}

const FALLBACK_TITLE =
  '거래시간을 서버에서 받지 못해 이 PC 시각으로만 계산했습니다 — 공휴일 휴장은 반영하지 못합니다.'

/** 미국장 폴백 — PC 판정(KRX 시간표)을 미국장 문구로 옮기면 거짓이 된다. */
const FALLBACK_TITLE_FOREIGN =
  '거래시간을 서버에서 받지 못했습니다 — 이 PC 시각 판정은 KRX 기준이라 이 시장에는 쓸 수 없어 표시하지 않습니다.'

function joined(...parts: (string | undefined | null)[]): string {
  return parts.filter((p): p is string => !!p && p.trim().length > 0).join(' · ')
}

/** 서버 문구에서 `(다음 개장 …)` 꼬리를 뗀 머리말. 배지는 좁다 — 툴팁이 전문을 갖는다. */
function head(label: string): string {
  const i = label.indexOf(' (다음 개장')
  return (i >= 0 ? label.slice(0, i) : label).trim()
}

/**
 * @param server `GET /api/market/session` 판정. 아직 못 받았거나 실패면 `null`.
 * @param local  PC 시각만으로 낸 종전 판정. **KRX 시간표로만 계산된 값이다.**
 * @param market 이 배지가 말하는 시장. 기본 `kr_stock`(종전 동작).
 */
export function marketBadgeView(
  server: MarketSessionInfo | null | undefined,
  local: LocalMarketState,
  market: BadgeMarket = 'kr_stock',
): MarketBadgeView {
  const name = MARKET_NAME[market] ?? ''
  /** 배지 문구 앞에 시장 이름을 붙인다 — 지수 옆의 이름 없는 `장중` 은 KRX 로 읽힌다. */
  const tag = (label: string) => (name ? `${name} ${label}` : label)
  /**
   * PC 시각 폴백을 이 시장에 쓸 수 있는가. **KRX 주식 시간표**라 주식에서만 참이다.
   * ★국내 선물·옵션도 아니다★ 같은 KRX 여도 마감이 15:45 라, 15:30~15:45 에
   * 폴백을 옮겨 적으면 **열려 있는 장을 「장 마감」이라고** 말한다. 시간외 단일가도
   * 파생에는 없다 — 16~18시에 '시간외' 라고 적으면 없는 창을 열어 주는 셈이다.
   */
  const localApplies = market === 'kr_stock'

  // ── 서버 판정이 없다.
  if (!server) {
    // KRX 라면 종전대로 그리되 근거가 약하다는 것을 밝힌다.
    if (localApplies) {
      return { label: local.label, color: local.color, title: FALLBACK_TITLE }
    }
    // 그 밖의 시장에는 PC 판정이 **근거가 아니다.** 옮겨 적으면 우리 낮에
    // 닫혀 있는 미국장을 '장중' 이라고 말하게 된다 — 지우는 것보다 나쁘다.
    return { label: tag('확인 불가'), color: 'muted', title: FALLBACK_TITLE_FOREIGN }
  }

  if (server.is_open) {
    // 열려 있다. 서버 문구가 "정규장 — 오늘은 수능일이라 16:30 마감" 처럼
    // 오늘만의 사정을 담고 있으면 그것을 배지에 그대로 쓴다(머리말이 짧다).
    const h = head(server.label)
    return {
      label: tag(h === '정규장' ? '장중' : h),
      color: 'profit',
      title: joined(server.label, server.schedule, server.caveat),
    }
  }

  const h = head(server.label)
  const title = joined(server.label, server.schedule, server.caveat)

  if (h.startsWith('휴장')) {
    // 휴장일에는 시간외 단일가도 없다 — PC 시각이 16~18시라 해도 '시간외' 라고
    // 적으면 안 된다(고객이 주문을 넣고 기다리게 된다).
    return { label: tag('휴장'), color: 'muted', title }
  }
  if (h.startsWith('개장 지연')) {
    return { label: tag('개장 전'), color: 'muted', title }
  }
  // 서버는 정규장만 판정한다. 시간외 단일가(16:00~18:00)는 서버 모델에 없으므로
  // **거래일에 한해** 종전 PC 판정을 그대로 쓴다.
  // ★KRX 에서만이다★ 미국장의 프리/애프터마켓은 시간대도 시간표도 다르다 —
  // KST 16~18시를 그쪽 '시간외' 로 옮기면 없는 장을 열어 주는 셈이다.
  if (localApplies && local.state === 'after') {
    return { label: local.label, color: 'loss', title }
  }
  // 서버 문구가 비어 있을 때만 되돌아간다. `tag('')` 는 시장 이름만 남아 참이 되므로
  // **꼬리표를 붙이기 전에** 고른다.
  const body = h || (localApplies ? local.label : '장 마감')
  return { label: tag(body), color: 'muted', title }
}
