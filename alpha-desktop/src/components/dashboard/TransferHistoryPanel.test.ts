/**
 * ★왜 소스를 읽나★ `TransferHistoryPanel.tsx` 는 WS 패널이 아니라 데이터 패칭
 * 컴포넌트라 `wsReauthWiring.test.ts` 와 같은 이유로 vitest 렌더 대상으로 올리지
 * 않는다 — 판정 대상은 "거래소 이름표를 제 사본으로 짓지 않는가"뿐이다.
 *
 * ★배경★ `coinmarket.ts` 의 `KR_EXCHANGE_LABEL` 머리말이 스스로 "한 벌로 둔다:
 * 두 벌로 두면 같은 거래소에 다른 이름이 붙는다" 고 적어 뒀는데, 이 패널이
 * `coinone/upbit/bithumb → 코인원/업비트/빗썸` 을 그대로 다시 적은 두 번째
 * 사본을 갖고 있었다(`krExchangeLabel.test.ts` 는 `coinmarket.ts` 자신만 보고
 * 이 사본은 못 본다 — 대조가 0곳이었다). 지금은 같은 값이라 화면은 안 갈리지만,
 * `coinmarket.ts` 쪽 표가 바뀌면(거래소 추가 등) 이 패널만 조용히 남는다.
 * `../../api/coinmarket` import 로 바꿔 사본을 없앴다(lane:dev, 2026-10-25).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { KR_EXCHANGE_LABEL } from '../../api/coinmarket'

const PANEL = readFileSync(resolve(__dirname, './TransferHistoryPanel.tsx'), 'utf-8')

describe('TransferHistoryPanel — 거래소 이름표는 한 벌(coinmarket.KR_EXCHANGE_LABEL)', () => {
  it('공유 표를 import 해서 쓴다(제 사본을 짓지 않는다)', () => {
    expect(PANEL).toContain("from '../../api/coinmarket'")
    expect(PANEL).toContain('KR_EXCHANGE_LABEL')
  })

  it('리터럴 거래소 이름표 사본이 없다 — upbit/bithumb/coinone 세 키를 직접 선언하지 않는다', () => {
    expect(PANEL).not.toMatch(/coinone:\s*['"]코인원['"]/)
    expect(PANEL).not.toMatch(/upbit:\s*['"]업비트['"]/)
    expect(PANEL).not.toMatch(/bithumb:\s*['"]빗썸['"]/)
  })

  it('공유 표는 이 패널이 쓰는 세 거래소를 모두 안다', () => {
    for (const ex of ['coinone', 'upbit', 'bithumb']) {
      expect(KR_EXCHANGE_LABEL[ex]).toBeTruthy()
    }
  })
})
