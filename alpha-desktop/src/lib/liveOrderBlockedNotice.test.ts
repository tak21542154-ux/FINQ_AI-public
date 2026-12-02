// @vitest-environment node
// ↑ 이 시험의 전이 폐포에 DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  isLiveOrderBlockedAssetClass,
  liveOrderBlockedNotice,
  liveOrderBlockedNames,
  marketplaceLiveOrderBlockedBadge,
  marketplaceLiveOrderBlockedNotice,
  marketplaceLiveOrderBlockedShort,
  scheduledFormLiveOrderBlockedNotice,
  manualOrderLiveOrderBlockedNotice,
  runningLiveOrderBlockedShort,
  strategyCreatedText,
  strategyBatchCreatedText,
  LIVE_ORDER_BLOCKED_MARK,
} from './liveOrderBlockedNotice'
import { paperModeInfo } from './paperMode'
import { assetSupportMatrix } from './assetSupportMatrix'
import { DEAD_INSTANCE_MARK } from './deadInstanceNotice'
import { STALE_LINK_MARK } from './instanceAssetNote'

describe('liveOrderBlockedNotice', () => {
  it('국내 선물·옵션만 막힌 자산군이다', () => {
    expect(isLiveOrderBlockedAssetClass('kr_futures')).toBe(true)
    expect(isLiveOrderBlockedAssetClass('kr_options')).toBe(true)
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures'] as const) {
      expect(isLiveOrderBlockedAssetClass(ac)).toBe(false)
    }
  })

  it('자산군을 모르면 아무 말도 하지 않는다 — 넓혀 말하지 않는다', () => {
    expect(liveOrderBlockedNotice(undefined)).toBeNull()
    expect(liveOrderBlockedNotice(null)).toBeNull()
    expect(liveOrderBlockedNotice('')).toBeNull()
  })

  it('전문은 되는 것과 안 되는 것을 갈라 적는다', () => {
    const n = liveOrderBlockedNotice('kr_futures')
    expect(n).not.toBeNull()
    expect(n!.mark).toBe(LIVE_ORDER_BLOCKED_MARK)
    expect(n!.text).toContain('전송되지 않습니다')
    expect(n!.text).toContain('모의투자로 켜셔도 같습니다')
    // 되는 것을 안 된다고 말하지 않는다 — 시세·잔고·전략 가동은 실제로 된다.
    expect(n!.text).toContain('시세·잔고 조회')
    expect(n!.text).toContain('체결내역에도 아무것도 남지 않습니다')
  })

  it('표식이 ⛔(시작 불가)·⚠(지난 스냅샷) 와 겹치지 않는다', () => {
    expect(LIVE_ORDER_BLOCKED_MARK).not.toBe(DEAD_INSTANCE_MARK)
    expect(LIVE_ORDER_BLOCKED_MARK).not.toBe(STALE_LINK_MARK)
  })

  it('상태·모의 여부가 결과를 바꾸지 않는다 — 계좌의 성질이다', () => {
    // 같은 자산군이면 언제나 같은 답이다(호출부가 상태를 넘기지 못하게 인자가 하나다).
    expect(liveOrderBlockedNotice('kr_options')?.text).toBe(liveOrderBlockedNotice('kr_futures')?.text)
  })

  it('묶음 줄은 막힌 계좌가 하나도 없으면 빈 배열이다', () => {
    expect(liveOrderBlockedNames([{ name: 'A', assetClass: 'stock' }])).toEqual([])
    expect(liveOrderBlockedNames([])).toEqual([])
  })

  it('묶음 줄은 이름을 지어내지 않는다', () => {
    expect(
      liveOrderBlockedNames([
        { name: '선물 계좌', assetClass: 'kr_futures' },
        { name: '  ', assetClass: 'kr_options' },
        { name: '키움', assetClass: 'stock' },
      ]),
    ).toEqual(['선물 계좌', '이름 없는 계좌'])
  })

  it('판정이 한 벌이다 — paperMode 의 no-order 와 어긋나지 않는다', () => {
    for (const ac of ['kr_futures', 'kr_options'] as const) {
      expect(paperModeInfo(ac, 'openapi')?.kind).toBe('no-order')
      expect(isLiveOrderBlockedAssetClass(ac)).toBe(true)
    }
    expect(paperModeInfo('stock', 'openapi')?.kind).not.toBe('no-order')
  })

  it('판정이 한 벌이다 — 지원 표의 실전 칸과 어긋나지 않는다', () => {
    for (const row of assetSupportMatrix()) {
      if (row.live.state === 'pending') continue // 아직 안 연 자산군은 이 판정 밖이다
      expect(row.live.state === 'no').toBe(isLiveOrderBlockedAssetClass(row.assetClass))
    }
  })
})

describe('전략마켓 — 담기 전에 말한다 (ⓐ-3ᵖ³)', () => {
  it('국내 선물·옵션 템플릿에만 배지가 붙는다 — 없는 경고를 만들지 않는다', () => {
    expect(marketplaceLiveOrderBlockedBadge('kr_futures')).toContain('주문 미전송')
    expect(marketplaceLiveOrderBlockedBadge('kr_options')).toContain('주문 미전송')
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures', 'all', '']) {
      expect(marketplaceLiveOrderBlockedBadge(ac)).toBeNull()
    }
  })

  it('자산군을 모르면 아무 말도 하지 않는다 — 목록은 열리자마자 빈 값으로 물어 온다', () => {
    expect(marketplaceLiveOrderBlockedBadge(undefined)).toBeNull()
    expect(marketplaceLiveOrderBlockedBadge(null)).toBeNull()
    expect(marketplaceLiveOrderBlockedNotice(undefined)).toBeNull()
    expect(marketplaceLiveOrderBlockedShort(undefined)).toBeNull()
  })

  it('배지·상세·토스트가 같은 판정을 쓴다 — 셋이 갈리면 화면이 서로 다른 말을 한다', () => {
    for (const ac of ['kr_futures', 'kr_options', 'stock', 'crypto', 'futures', undefined]) {
      const blocked = isLiveOrderBlockedAssetClass(ac as never)
      expect(marketplaceLiveOrderBlockedBadge(ac)).toStrictEqual(blocked ? expect.any(String) : null)
      expect(marketplaceLiveOrderBlockedNotice(ac)).toStrictEqual(blocked ? expect.any(Object) : null)
      expect(marketplaceLiveOrderBlockedShort(ac)).toStrictEqual(blocked ? expect.any(String) : null)
    }
  })

  it('되는 일까지 못 하게 하지 않는다 — 담기·등록은 된다고 갈라 적는다(§178)', () => {
    const text = marketplaceLiveOrderBlockedNotice('kr_futures')!.text
    expect(text).toContain('담아서 등록하시는 것과 조건 감시·기록은 실제로 되지만')
    expect(text).toContain('주문은 나가지 않고')
    expect(text).toContain('모의투자로 켜셔도 같습니다')
  })

  it('계좌 목록 문구를 베끼지 않는다 — 담기 전에 잔고 이야기는 뜻이 없다', () => {
    const market = marketplaceLiveOrderBlockedNotice('kr_futures')!.text
    expect(market).not.toBe(liveOrderBlockedNotice('kr_futures')!.text)
    expect(market).toContain('이 템플릿은')
  })

  it('템플릿 종류로 가르지 않는다 — 자산군의 성질이다', () => {
    expect(marketplaceLiveOrderBlockedNotice('kr_options')!.text).toBe(
      marketplaceLiveOrderBlockedNotice('kr_futures')!.text,
    )
    expect(marketplaceLiveOrderBlockedNotice('KR_Futures ')!.mark).toBe(LIVE_ORDER_BLOCKED_MARK)
  })

  it('토스트 한 줄은 전문을 다시 붙이지 않는다 — 짧아야 읽힌다', () => {
    const short = marketplaceLiveOrderBlockedShort('kr_futures')!
    expect(short.length).toBeLessThan(40)
    expect(short).toContain('주문이 전송되지 않습니다')
  })

  /* ── 예약매매 «등록 폼»(`StrategyForm`) · 조각 ⓐ-3ᵖ⁸ ────────────────────── */

  it('국내 선물·옵션 계좌를 고르면 폼이 등록 전에 말한다 — 다른 자산군엔 상자가 없다', () => {
    for (const ac of ['kr_futures', 'kr_options']) {
      const n = scheduledFormLiveOrderBlockedNotice(ac)!
      expect(n.mark).toBe(LIVE_ORDER_BLOCKED_MARK)
      expect(n.text).toContain('주문이 증권사로 전송되지')
    }
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures']) {
      expect(scheduledFormLiveOrderBlockedNotice(ac)).toBeNull()
    }
  })

  it('모르면 아무 말도 하지 않는다 — 빈 값·null 에 상자를 그리지 않는다', () => {
    expect(scheduledFormLiveOrderBlockedNotice('')).toBeNull()
    expect(scheduledFormLiveOrderBlockedNotice(null)).toBeNull()
    expect(scheduledFormLiveOrderBlockedNotice(undefined)).toBeNull()
  })

  it('폼 문구는 계좌 목록·전략마켓을 베끼지 않는다 — 지금은 이 계좌로 «등록하려는» 참이다', () => {
    const form = scheduledFormLiveOrderBlockedNotice('kr_futures')!.text
    expect(form).not.toBe(liveOrderBlockedNotice('kr_futures')!.text)
    expect(form).not.toBe(marketplaceLiveOrderBlockedNotice('kr_futures')!.text)
    expect(form).toContain('지금 고른 계좌는')
  })

  it('되는 일까지 못 하게 말하지 않는다 — 등록·감시·기록은 된다고 갈라 적는다(§178)', () => {
    const form = scheduledFormLiveOrderBlockedNotice('kr_options')!.text
    expect(form).toContain('등록과 조건 감시·기록은 실제로 되지만')
    expect(form).toContain('주문은 나가지 않고')
    expect(form).toContain('모의투자로 켜셔도 같습니다')
  })

  it('등록 성공 토스트 — 주문이 나가는 자산군은 종전 문장 그대로다(한 글자도 안 바꾼다)', () => {
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures', '', null, undefined]) {
      expect(strategyCreatedText('삼성전자(005930)', ac)).toBe(
        '전략 등록 완료 — 삼성전자(005930) · 조건 도달 시 시스템트레이딩 실행',
      )
    }
  })

  it('등록 성공 토스트 — 국내 선물·옵션에는 「시스템트레이딩 실행」을 말하지 않는다(§178)', () => {
    for (const ac of ['kr_futures', 'kr_options']) {
      const t = strategyCreatedText('코스피200 선물(101W12)', ac)
      expect(t).toContain('전략 등록 완료 — 코스피200 선물(101W12)')
      expect(t).not.toContain('조건 도달 시 시스템트레이딩 실행')
      expect(t).toContain('주문이 증권사로 전송되지')
      expect(t).toContain('감시·기록은 되지만')
    }
  })

  it('폼·토스트가 계좌 목록과 같은 판정 한 벌을 쓴다 — 갈리면 화면이 서로 다른 말을 한다', () => {
    for (const ac of ['kr_futures', 'kr_options', 'stock', 'crypto', 'futures', '', undefined]) {
      const blocked = isLiveOrderBlockedAssetClass(ac as never)
      expect(scheduledFormLiveOrderBlockedNotice(ac)).toStrictEqual(blocked ? expect.any(Object) : null)
      expect(strategyCreatedText('x', ac).includes('시스템트레이딩 실행')).toBe(!blocked)
    }
  })
  // ── 차트 이미지 «배치 등록» 토스트(`ImageProposeModal`) ──────────────────────
  it('배치 등록 토스트 — 주문이 나가는 자산군은 종전 문장 그대로다(한 글자도 안 바꾼다)', () => {
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures', '', null, undefined]) {
      expect(strategyBatchCreatedText(3, ac)).toBe('3개 전략 등록 완료 — 조건 도달 시 시스템트레이딩')
    }
  })

  it('배치 등록 토스트 — 국내 선물·옵션에는 「시스템트레이딩」을 말하지 않는다(§178)', () => {
    for (const ac of ['kr_futures', 'kr_options']) {
      const t = strategyBatchCreatedText(3, ac)
      // 등록 자체는 실제로 된 일이라 건수는 그대로 밝힌다.
      expect(t).toContain('3개 전략 등록 완료')
      expect(t).not.toContain('조건 도달 시 시스템트레이딩')
      expect(t).toContain('주문이 증권사로 전송되지')
      expect(t).toContain('체결내역에도 아무것도 남지 않습니다')
    }
  })

  it('배치 토스트도 계좌 목록·등록 폼과 같은 판정 한 벌을 쓴다', () => {
    for (const ac of ['kr_futures', 'kr_options', 'stock', 'crypto', 'futures', '', undefined]) {
      const blocked = isLiveOrderBlockedAssetClass(ac as never)
      expect(strategyBatchCreatedText(1, ac).includes('시스템트레이딩')).toBe(!blocked)
      // 폼 전문과 같은 갈래여야 한다 — 갈리면 같은 계좌에 두 말을 한다.
      expect(scheduledFormLiveOrderBlockedNotice(ac) !== null).toBe(blocked)
    }
  })
})

// ── 수동 주문 패널(`DerivativesOrderPanel`) — 「연동하면 나간다」는 거짓말 ────────
//
// ★2026-09-20 실측★ `_LIVE_ORDER_ENABLED` 는 `kis_derivatives_broker.py:42` 의 모듈
// 상수(`False`)라 **키와 무관**하다. 실키를 연동해도 주문 POST 는 그대로 막힌다.
// 그런데 이 패널의 배너는 「실키(선물옵션 계좌) 연동 후 주문이 전송됩니다」 라고,
// 아래 줄은 「실주문은 실키 검증 후 동작」 이라고 적었다 — 되지 않는 일을 조건만
// 채우면 된다고 말한 것이다(§178).
describe('수동 주문 패널 — 「앱키를 연동해도 같다」 를 못박는다', () => {
  it('막힌 자산군에만 전문이 서고, 나가는 자산군에는 아무 말도 하지 않는다', () => {
    expect(manualOrderLiveOrderBlockedNotice('kr_futures')).not.toBeNull()
    expect(manualOrderLiveOrderBlockedNotice('kr_options')).not.toBeNull()
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures']) {
      expect(manualOrderLiveOrderBlockedNotice(ac)).toBeNull()
    }
    expect(manualOrderLiveOrderBlockedNotice(undefined)).toBeNull()
    expect(manualOrderLiveOrderBlockedNotice(null)).toBeNull()
  })

  it('전문은 «키를 넣어도 같다» 와 «되는 것» 을 갈라 적는다', () => {
    const n = manualOrderLiveOrderBlockedNotice('kr_futures')!
    expect(n.mark).toBe(LIVE_ORDER_BLOCKED_MARK)
    // 이 자리의 고객은 [매수]·[매도] 를 누르려는 참이다.
    expect(n.text).toContain('[매수]·[매도]')
    expect(n.text).toContain('전송되지 않습니다')
    expect(n.text).toContain('모의투자로 켜셔도 같습니다')
    // ★이 줄이 이 조각의 전부다★ 키를 넣으면 된다고 읽히지 않게 못박는다.
    expect(n.text).toContain('앱키를 연동하셔도 지금은 같습니다')
    // 되는 것을 안 된다고 말하지 않는다.
    expect(n.text).toContain('시세·잔고 조회는 실제로 되지만')
    expect(n.text).toContain('체결내역에도 아무것도 남지 않습니다')
  })

  it('가동 중 한 줄은 «돈다» 와 «안 나간다» 를 같이 적는다', () => {
    const s = runningLiveOrderBlockedShort('kr_options')!
    expect(s).toContain('조건 감시·기록은 돌지만')
    expect(s).toContain('주문은 전송되지 않습니다')
    expect(s).toContain('앱키를 연동하셔도 같습니다')
    expect(runningLiveOrderBlockedShort('stock')).toBeNull()
    expect(runningLiveOrderBlockedShort(undefined)).toBeNull()
  })

  it('패널에 옛 거짓말이 한 글자도 안 남아 있고, 판정은 이 파일 한 벌을 쓴다', () => {
    const panel = readFileSync(
      join(__dirname, '..', 'components/trading/DerivativesOrderPanel.tsx'),
      'utf-8',
    )
    // 고객이 읽던 두 문장.
    expect(panel).not.toContain('연동 후 주문이 전송됩니다')
    expect(panel).not.toContain('실주문은 실키 검증 후 동작')
    // 문구를 이 파일에서 가져다 쓴다(패널이 제 사본을 만들지 않는다).
    expect(panel).toContain('manualOrderLiveOrderBlockedNotice')
    expect(panel).toContain('runningLiveOrderBlockedShort')
  })

  // ★같은 거짓말이 차트 쪽에도 한 벌 더 있었다 (2026-09-20 · 소스로 셌다)★
  //   `ChartPanelRouter` 의 국내 선물·옵션 갈래는 `fromInstance` 만 보고 **무조건**
  //   서는데(자격증명을 보는 줄이 0곳), 화면은 「선물옵션 차트는 실키 연동 후
  //   제공됩니다」라고 적고 있었다. 주문 쪽과 같은 대가를 치르는 말이다.
  it('선물옵션 차트 빈상태도 «키를 넣으면 열린다» 고 말하지 않는다', () => {
    const router = readFileSync(
      join(__dirname, '..', 'components/trading/ChartPanelRouter.tsx'),
      'utf-8',
    )
    const empty = router.slice(router.indexOf('선물옵션 차트'))
    expect(empty).not.toContain('실키 연동 후 제공됩니다')
    expect(empty).not.toContain('TR(실키) 연동이 필요합니다')
    expect(empty).toContain('앱키를 연동하셔도')
  })
})
