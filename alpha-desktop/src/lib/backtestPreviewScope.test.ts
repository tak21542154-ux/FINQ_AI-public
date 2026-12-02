import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import {
  BACKTEST_UNSUPPORTED_ASSET_CLASSES,
  backtestPreviewAvailable,
  backtestPreviewBlockNote,
} from './backtestPreviewScope'
import { finqConditionPreviewBlockNote } from './finqConditionEntryScope'
import { isLiveOrderBlockedAssetClass } from './liveOrderBlockedNotice'

describe('backtestPreviewAvailable — 일봉 소스가 있는 자산군만 미리보기를 낸다', () => {
  it('국내 선물·국내 옵션은 못 낸다 — 두 소스 다 코드를 못 받는다(실측)', () => {
    // ccxt(binance) 는 `101W9000` 을 모르고, FDR 은 야후로 떨어져 404 를 낸다.
    expect(backtestPreviewAvailable('kr_futures')).toBe(false)
    expect(backtestPreviewAvailable('kr_options')).toBe(false)
  })

  it('나머지 자산군은 그대로 돈다 — 되던 것을 뺏지 않는다', () => {
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures']) {
      expect(backtestPreviewAvailable(ac)).toBe(true)
    }
  })

  it('모르는 자산군은 되는 쪽으로 둔다 — 조건검색식 가드와 기본값이 반대다', () => {
    // 여기서 막으면 멀쩡히 돌아가던 읽기 전용 기능을 근거 없이 뺏는 것이다.
    expect(backtestPreviewAvailable('bond')).toBe(true)
    expect(backtestPreviewAvailable('')).toBe(true)
  })

  it('아직 안 불러온 상세(undefined)는 되는 쪽으로 둔다 — 마켓 상세가 열리자마자 묻는다', () => {
    // `TemplateDetailModal` 은 `detail` 이 `null` 인 채로 먼저 렌더된다. 그때 막는 쪽으로
    // 판정하면 멀쩡한 템플릿의 버튼이 한 박자 죽었다 살아난다.
    expect(backtestPreviewAvailable(undefined)).toBe(true)
    expect(backtestPreviewBlockNote(undefined)).toBeNull()
  })

  it('막는 목록은 그 둘뿐이다 — 늘리려면 실측이 있어야 한다', () => {
    expect([...BACKTEST_UNSUPPORTED_ASSET_CLASSES]).toEqual(['kr_futures', 'kr_options'])
  })
})

describe('backtestPreviewBlockNote — 종목 탓으로 읽히지 않게 말한다', () => {
  it('낼 수 있는 자산군은 사유가 없다', () => {
    expect(backtestPreviewBlockNote('stock')).toBeNull()
    expect(backtestPreviewBlockNote('futures')).toBeNull()
  })

  it("'데이터 부족' 이라고 하지 않는다 — 종목을 바꾸면 될 것처럼 들린다", () => {
    const note = backtestPreviewBlockNote('kr_futures')!
    expect(note).not.toContain('데이터 부족')
    expect(note).toContain('어떤 종목코드를 넣어도')
    expect(note).toContain('종목 문제가 아니니')
  })

  it('등록·조건 감시는 된다는 것을 같이 말한다 — 여기서 포기하면 안 된다', () => {
    // 조건검색식 갈래와 달리 국내선물 **가격 진입** 전략은 실제로 등록되고 돌아간다.
    expect(backtestPreviewBlockNote('kr_futures')).toContain('가격이하·가격이상·즉시 진입은 등록과 조건 감시·기록이 정상적으로 되고')
    expect(backtestPreviewBlockNote('kr_options')).toContain('가격이하·가격이상·즉시 진입은 등록과 조건 감시·기록이 정상적으로 되고')
  })

  // ★2026-09-07 — 옛 계약을 뒤집었다(§178)★ 종전에는 「등록과 **운용**은 정상적으로
  // 됩니다」였는데, 이 사유가 뜨는 두 자산군은 주문이 증권사로 전송되지 않는다
  // (`_LIVE_ORDER_ENABLED=False`). '운용 정상' 은 주문까지 나간다로 읽히는 말이었다.
  it("'운용은 정상' 이라고 뭉뚱그리지 않는다 — 주문은 나가지 않는다", () => {
    for (const ac of ['kr_futures', 'kr_options'] as const) {
      const note = backtestPreviewBlockNote(ac)!
      expect(note).not.toContain('등록과 운용은 정상적으로 됩니다')
      expect(note).toContain('주문이 증권사로 전송되지 않습니다')
      expect(note).toContain('모의투자로 켜셔도 같습니다')
      // 판정을 두 벌로 만들지 않았다 — 주문 미전송 판정 한 벌과 같은 답이어야 한다.
      expect(isLiveOrderBlockedAssetClass(ac)).toBe(true)
    }
  })

  // ★2026-10-03 — 「등록은 정상」 은 가격 진입에만 참이다(§178)★ `986f6ccf2` 뒤로 지표
  // 진입 넷은 바로 이 자산군에서 서버가 등록을 거절한다. 되는 것만 적고 넘어가면 고객은
  // 「RSI 과매도」 를 고르고 [전략 등록] 을 눌러 거절을 받는다 — 이 상자를 읽은 직후에.
  it('지표 진입은 등록이 안 된다는 것도 같이 말한다 — 같은 까닭이다', () => {
    for (const ac of ['kr_futures', 'kr_options'] as const) {
      const note = backtestPreviewBlockNote(ac)!
      expect(note).toContain('지표 진입(RSI·MACD·이동평균·볼린저)은 같은 까닭으로 등록되지 않습니다')
      // 옛 말(지표까지 등록된다고 읽히는 한 줄)이 남아 있지 않다.
      expect(note).not.toContain('등록과 조건 감시·기록은 정상적으로 됩니다')
      expect(note).not.toContain('등록과 운용은 정상적으로 됩니다')
    }
  })

  it('자산군 이름을 사람 말로 적는다', () => {
    expect(backtestPreviewBlockNote('kr_futures')).toContain('국내 선물은')
    expect(backtestPreviewBlockNote('kr_options')).toContain('국내 옵션은')
  })

  it('조건검색식 사유와 섞이지 않는다 — 서로 다른 사실이다', () => {
    // finq 쪽은 '등록 자체가 안 되는 조합', 이쪽은 '등록은 되는데 성과만 못 낸다'.
    const mine = backtestPreviewBlockNote('kr_futures')!
    const finq = finqConditionPreviewBlockNote('kr_futures')!
    expect(mine).not.toBe(finq)
    expect(finq).toContain('등록할 수 없는 조합')
    expect(mine).not.toContain('등록할 수 없는 조합')
  })
})
// ── 「➕ 새 전략 등록」(예약 매매) 의 [🔍 30일 미리보기] 도 이 한 벌을 부른다 ──
//
// (2026-10-09 · 조각 `ᵈʳᵛ-ⁱⁿᵈᵏʳᵖʳᵛ`) 그 버튼은 ⑴ 누르기 전 ★0글자★ 였고 ⑵ 누르면
// 내부 자산군 토큰(`kr_futures 자산군은 …`)을 고객에게 그대로 보여 줬다. 서버
// `/preview` 는 이 자산군을 **진입 조건과 무관하게** 이 문장으로 막는다
// (`scheduled_strategy.py:693` → `_kr_derivative_block_reason`).
describe('ScheduledStrategyPanel — 누르기 전에 같은 말을 적고 버튼을 잠근다', () => {
  /** 소스를 읽어 배선을 센다 — 저장소가 `core.autocrlf=true` 라 줄끝을 맞춘 뒤 본다. */
  const src = (rel: string) =>
    readFileSync(new URL(rel, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
  const panel = src('../components/trading/ScheduledStrategyPanel.tsx')

  it('판정을 한 번 만들고 ⑴ 누르기 전 화면 ⑵ 버튼 잠금 ⑶ 누른 뒤 문구에 모두 쓴다', () => {
    expect(panel).toContain("from '../../lib/backtestPreviewScope'")
    expect(panel).toContain('const previewBlockNote = backtestPreviewBlockNote(ac)')
    expect(panel).toContain('{previewBlockNote && (')
    expect(panel).toContain('disabled={previewing || !!previewBlockNote}')
    expect(panel).toContain('previewBlockNote ??')
  })

  it('★내부 자산군 토큰을 고객에게 찍는 옛 문구가 사라졌다★', () => {
    expect(panel).not.toContain('setPreviewMsg(`${ac} 자산군은 일봉 시세가 없어')
    // 표 밖의 값은 이름 한 벌을 거친다 — 모르면 받은 값을 그대로 적는다(§178).
    expect(panel).toContain('${assetClassLabel(ac)} 자산군은 일봉 시세가 없어')
  })

  it('같은 문장을 위아래로 두 번 읽히지 않는다 — 형제 폼과 같은 규율', () => {
    expect(panel).toContain('{previewMsg && !preview && !previewBlockNote && (')
  })

  it('막는 자산군은 그 패널의 화이트리스트와 정확히 어긋나지 않는다', () => {
    // 패널은 화이트리스트(일봉 오는 다섯)로 게이트를 걸고, 문장만 이 한 벌에서 가져온다.
    // 둘이 갈리면 「막혔는데 사유 0글자」 또는 「사유는 떴는데 호출은 나간다」 가 된다.
    const previewable = ['stock', 'us_stock', 'crypto', 'spot', 'futures']
    for (const ac of previewable) expect(backtestPreviewBlockNote(ac)).toBeNull()
    for (const ac of BACKTEST_UNSUPPORTED_ASSET_CLASSES) {
      expect(previewable).not.toContain(ac)
      expect(backtestPreviewBlockNote(ac)).not.toBeNull()
    }
  })
})
