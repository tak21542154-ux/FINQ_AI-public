import { describe, it, expect } from 'vitest'
import {
  scanPriceTitle,
  scanPriceTime,
  scanPriceMetaNote,
  SCAN_PRICE_LABEL,
  SCAN_PRICE_TITLE_PLAIN,
  SCAN_PRICE_STALE_NOTE,
} from './scanPriceLabel'
import { kstTimeLabel } from './scheduledFailAt'

describe('scanPriceLabel — 조건검색 표의 가격 열은 「현재가」가 아니다', () => {
  it('이름표가 「현재가」라고 말하지 않는다', () => {
    expect(SCAN_PRICE_LABEL).toBe('스캔 시세')
    expect(SCAN_PRICE_LABEL).not.toContain('현재가')
  })

  it('스캔 시각을 읽으면 시:분을 앞에 달아 말한다', () => {
    const t = scanPriceTitle('2026-09-05T01:23:45+00:00')
    const at = scanPriceTime('2026-09-05T01:23:45+00:00')
    expect(at).not.toBeNull()
    expect(t.startsWith(`${at} 스캔이 받은 시세입니다`)).toBe(true)
  })

  // ★못 읽은 시각을 지어내지 않는다★(§178)
  it('시각이 없거나 못 읽으면 시각만 빼고 같은 말을 한다', () => {
    for (const bad of [undefined, null, '', '   ', 'not-a-date']) {
      expect(scanPriceTime(bad)).toBeNull()
      expect(scanPriceTitle(bad)).toBe(SCAN_PRICE_TITLE_PLAIN)
    }
  })

  // ★언제나 참인 것만 말한다★ 방금 누른 스캔이면 지금 값과 같을 수 있다.
  it('「지금 시세가 아니다」라고 단정하지 않는다 — 갱신되지 않는다고만 말한다', () => {
    for (const t of [SCAN_PRICE_TITLE_PLAIN, scanPriceTitle('2026-09-05T01:23:45Z')]) {
      expect(t).toContain('지금 시세로 갱신되지 않습니다')
      expect(t).not.toContain('지금 시세가 아닙니다')
      expect(t).not.toContain('전일')
      expect(t).not.toContain('종가')
    }
  })

  // ★어휘를 두 벌로 만들지 않는다★ 빈 결과 안내가 쓰는 그 버튼 이름 그대로다.
  it('다시 받는 방법을 화면에 있는 버튼 이름으로 말한다', () => {
    expect(SCAN_PRICE_TITLE_PLAIN).toContain('[▶ 실행]')
  })

  // ★기기 시간대로 적지 않는다★ 이 시각은 장 시간(KST)의 사실이다 — 시간대가
  //   KST 가 아닌 PC 에서 장이 열리지도 않은 시각이 적히던 자리다(§178).
  it('시각 표기는 이 앱의 KST 한 벌이다', () => {
    const iso = '2026-09-05T01:23:45Z'
    expect(scanPriceTime(iso)).toBe(kstTimeLabel(iso))
    expect(scanPriceTime(iso)).toBe('10:23 KST')   // 01:23 UTC = 10:23 KST
  })

  // ★offset 이 없는 회도 UTC 로 읽는다★ naive 컬럼을 타는 자리가 있다.
  it('시간대 꼬리표가 없으면 UTC 로 읽는다 — 기기 시간대로 오해하지 않는다', () => {
    expect(scanPriceTime('2026-09-05T01:23:45')).toBe('10:23 KST')
    expect(scanPriceTime('2026-09-05 01:23:45')).toBe('10:23 KST')
  })

  describe('scanPriceMetaNote — 마우스를 올리지 않아도 «언제 받은 값인지» 가 보인다', () => {
    it('시각을 읽으면 열 이름표와 같은 글자로 한 조각을 낸다', () => {
      expect(scanPriceMetaNote('2026-09-05T01:23:45Z')).toBe(`10:23 KST ${SCAN_PRICE_LABEL}`)
    })

    // ★못 읽은 시각을 지어내지 않는다★ null 이면 화면이 그 조각을 아예 안 그린다.
    it('시각이 없거나 못 읽으면 null 이다', () => {
      for (const bad of [undefined, null, '', '   ', 'not-a-date']) {
        expect(scanPriceMetaNote(bad)).toBeNull()
      }
    })

    // ★두 자리가 같은 시각을 말해야 한다★ 툴팁 전문과 보이는 조각이 갈리면
    //   한 화면이 두 시각을 말하게 된다.
    it('툴팁 전문과 같은 시각을 쓴다', () => {
      const iso = '2026-09-05T01:23:45Z'
      expect(scanPriceTitle(iso).startsWith(`${scanPriceTime(iso)} `)).toBe(true)
      expect(scanPriceMetaNote(iso)!.startsWith(`${scanPriceTime(iso)} `)).toBe(true)
    })
  })
  // ── 「지금 시세가 아니다」를 보이게 말하는 줄 (2026-09-25) ─────────────
  describe('SCAN_PRICE_STALE_NOTE — 마우스를 올리지 않아도 «갱신되지 않는다» 를 읽는다', () => {
    // ★툴팁 전문과 같은 사실을 말해야 한다★ 한 화면이 두 말을 하면 안 된다.
    it('툴팁 전문이 말하던 두 가지를 그대로 담는다', () => {
      expect(SCAN_PRICE_STALE_NOTE).toContain('갱신되지 않습니다')
      expect(SCAN_PRICE_STALE_NOTE).toContain('[▶ 실행]')
      expect(SCAN_PRICE_TITLE_PLAIN).toContain('갱신되지 않습니다')
      expect(SCAN_PRICE_TITLE_PLAIN).toContain('[▶ 실행]')
    })

    // ★시각을 두 번 적지 않는다★ 시각은 위 요약줄(`scanPriceMetaNote`) 몫이다.
    it('시각을 말하지 않는다 — 그래서 서버가 시각을 안 줘도 이 줄은 선다', () => {
      expect(SCAN_PRICE_STALE_NOTE).not.toContain('KST')
      expect(scanPriceMetaNote(null)).toBeNull()   // 시각 조각은 그 회 안 붙는다
    })

  })
})
