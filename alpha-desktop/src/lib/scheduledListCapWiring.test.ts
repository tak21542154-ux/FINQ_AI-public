// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다
//   (`boardWaitNoteWiring.test.ts` 와 같은 이유).
/**
 * 「서버가 목록을 잘랐다」는 고지가 **세 덩어리 조건 바깥에 서 있는가**
 * (2026-09-26, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹²⁾ᵃ)
 *
 * ★왜 소스로 재는가★ 이 저장소에는 `@testing-library/react` 가 없어 패널을 띄울 수
 * 없다. 문장 자체는 순수 함수(`scheduledListCapNote`)가 못박아 뒀고 그쪽은
 * `closedScheduledList.test.ts` 가 문다. 그런데 **그리는 자리가 덩어리 조건 안에
 * 있으면** 고객이 보는 것은 종전 그대로다 — 타입도 린트도 빨개지지 않는다.
 * 앞 조각(`4224cc493`)이 남긴 구멍이 정확히 그것이었다 :: 꼬리줄이
 * `closed_items.length > 0` 에 갇혀 있어 **진행 200건 · 종료 0건인 계정에는 캡
 * 고지가 설 자리가 한 곳도 없었다.** 그래서 «어디에 그리는가»를 여기서 직접 센다.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect } from 'vitest'

const panel = readFileSync(
  resolve(__dirname, '..', 'components', 'trading', 'ScheduledStrategyPanel.tsx'),
  'utf-8',
)

describe('ScheduledStrategyPanel 배선 — 서버 캡 고지가 세 덩어리 위에 한 번만 선다', () => {
  it('캡은 «목록 전체» 로 센다 — 종료만 세면 진행 190 + 종료 10 이 새어 나간다', () => {
    expect(panel).toContain('const listCapNote = scheduledListCapNote(items.length)')
    expect(panel).not.toContain('scheduledListCapNote(closed_items.length)')
  })

  it('문장을 화면에서 짓지 않는다 — 어휘는 순수 함수 한 벌이다', () => {
    expect(panel).not.toContain('최대 200건까지 받았습니다')
    expect(panel).not.toContain('이보다 오래된 예약매매는')
  })

  it('그리는 자리가 «진행 중» 덩어리보다 위다 — 어느 덩어리 조건에도 안 걸린다', () => {
    const at = panel.indexOf('{listCapNote && (')
    expect(at).toBeGreaterThan(0)
    // 세 덩어리 머리보다 모두 앞에 있어야 한다.
    for (const head of [
      '<span>진행 중 ({active_items.length})</span>',
      '일시정지 ({paused_items.length})',
      '종료 ({closed_items.length})',
    ]) {
      const h = panel.indexOf(head)
      expect(h).toBeGreaterThan(0)
      expect(at).toBeLessThan(h)
    }
    // 그리고 한 곳뿐이다 — 덩어리마다 띄우면 같은 사실이 세 벌로 읽힌다.
    expect(panel.split('{listCapNote && (').length - 1).toBe(1)
  })

  it('같은 사실을 「종료」 꼬리줄이 또 말하지 않는다 — `received` 를 안 넘긴다', () => {
    expect(panel).not.toContain('received: items.length')
    expect(panel).toContain('total: closed_items.length, shown: closedShown,')
  })
})
