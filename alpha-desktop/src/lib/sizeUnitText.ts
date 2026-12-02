/**
 * 1회 투입액 옆에 붙는 **단위 표기** 한 벌.
 *
 * ★자산군을 봐야 한다★ 백엔드의 사이즈 타입은 해외주식도 `'usdt'` 다
 * (`scheduled_strategy.py:90` 의 pattern 이 `usdt|krw|shares|percent_balance`
 * 뿐이라 USD 를 담을 칸이 따로 없다). 그래서 타입만 보고 찍으면 **해외주식
 * 전략의 투입액이 `USDT`(코인 스테이블코인)로 표기된다.** 전략매매 등록 화면은
 * 이미 그것을 알고 있었다 — `ScheduledStrategyPanel.tsx` 의 `SIZE_TYPE_LABEL`
 * 이 `ac === 'us_stock' ? 'USD($)' : 'USDT'` 로 갈랐다. 그런데 같은 값을 찍는
 * 다른 세 화면(전략마켓 상세 · 조건검색 간편등록 · AI 포착종목)은 각자 제
 * `sizeUnitLabel` 을 갖고 있었고 **셋 다 그 갈래가 없었다.**
 *
 * 그래서 표기를 여기 한 벌로 모은다 — 같은 값을 네 화면이 다르게 말하지 않도록.
 */
export function sizeUnitText(sizeType?: string | null, assetClass?: string | null): string {
  switch (sizeType) {
    case 'krw':
      return '원'
    case 'usdt':
      // 백엔드 필드값은 'usdt' 그대로지만 해외주식 계좌의 정산 통화는 USD 다.
      return assetClass === 'us_stock' ? 'USD($)' : 'USDT'
    case 'shares':
      return '계약'
    case 'percent_balance':
      return '% (잔고 비율)'
    default:
      // 모르는 타입에 단위를 지어내지 않는다(§178).
      return ''
  }
}
