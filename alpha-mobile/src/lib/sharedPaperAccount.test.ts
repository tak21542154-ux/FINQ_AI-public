/**
 * sharedPaperAccount — 한 계좌를 나눠 쓰는 줄을 합계에서 한 번만 세는가.
 *
 * ★PC 것과 한 벌이다★ `alpha-desktop/src/lib/sharedPaperAccount.test.ts` 와 같은 글자다 —
 * 폰에서 «쟀다» 는 스냅샷을 한 번이라도 받았다는 뜻(`lastSyncAt > 0`)이고, 그 판정은
 * 부르는 쪽(`src/store/instances.tsx`)이 준다. 이 파일은 규칙 자체를 못질한다.
 *
 * 전제(백엔드 소스로 셌다 · 2026-09-19): 코인 모의투자는 사용자당 계좌가 **한 행**
 * (`PaperAccountState(user_id,'crypto')`)이고, 주식 모의는 `_mock_cache_key` 에
 * `instance_id` 가 들어가 인스턴스마다 갈린다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  sharedPaperAccountDropped,
  sharedPaperAccountKeep,
  sharedPaperAccountKey,
  sharedPaperAccountTotalNote,
} from './sharedPaperAccount'

type Row = { isMock?: boolean | null; assetClass?: string | null; measured?: boolean }
const measured = (r: Row) => r.measured === true
const keep = (rows: Row[]) => sharedPaperAccountKeep(rows, sharedPaperAccountKey, measured)

describe('sharedPaperAccountKey — 나눠 쓰는 계좌만 키가 선다', () => {
  it('코인 모의 계좌는 키가 선다', () => {
    expect(sharedPaperAccountKey({ isMock: true, assetClass: 'crypto' })).toBe('paper:crypto')
  })

  it('실계좌는 코인이어도 키가 없다 — 계좌번호·키가 인스턴스마다 다르다', () => {
    expect(sharedPaperAccountKey({ isMock: false, assetClass: 'crypto' })).toBeNull()
  })

  it('주식 모의는 인스턴스마다 계좌가 갈려 키가 없다', () => {
    expect(sharedPaperAccountKey({ isMock: true, assetClass: 'stock' })).toBeNull()
  })

  it('자산군을 모르는 옛 행은 뭉치지 않는다', () => {
    expect(sharedPaperAccountKey({ isMock: true })).toBeNull()
    expect(sharedPaperAccountKey({ isMock: true, assetClass: null })).toBeNull()
  })

  for (const ac of ['us_stock', 'spot', 'futures', 'kr_futures']) {
    it(`모의 ${ac} 은 뭉치지 않는다 — 한 행으로 쥔다는 근거가 없다`, () => {
      expect(sharedPaperAccountKey({ isMock: true, assetClass: ac })).toBeNull()
    })
  }
})

describe('sharedPaperAccountKeep — 합계에 넣을 줄', () => {
  it('키 없는 줄은 전부 남는다', () => {
    const rows: Row[] = [
      { isMock: false, assetClass: 'stock', measured: true },
      { isMock: true, assetClass: 'stock', measured: true },
      { isMock: false, assetClass: 'crypto', measured: true },
    ]
    expect(keep(rows)).toEqual([true, true, true])
    expect(sharedPaperAccountDropped(keep(rows))).toBe(0)
  })

  it('코인 모의가 하나뿐이면 0줄도 빠지지 않는다', () => {
    const rows: Row[] = [{ isMock: true, assetClass: 'crypto', measured: true }]
    expect(keep(rows)).toEqual([true])
  })

  it('★코인 모의가 둘이면 한 줄만 센다 — 합계가 두 배로 서던 자리★', () => {
    const rows: Row[] = [
      { isMock: true, assetClass: 'crypto', measured: true },
      { isMock: true, assetClass: 'crypto', measured: true },
    ]
    expect(keep(rows)).toEqual([true, false])
    expect(sharedPaperAccountDropped(keep(rows))).toBe(1)
  })

  it('셋이면 둘을 뺀다', () => {
    const rows: Row[] = Array.from({ length: 3 }, () => ({
      isMock: true as const, assetClass: 'crypto', measured: true,
    }))
    expect(sharedPaperAccountDropped(keep(rows))).toBe(2)
  })

  it('★잰 줄을 남긴다★ 앞줄이 못 잰 0 이면 뒤의 잰 줄이 산다', () => {
    const rows: Row[] = [
      { isMock: true, assetClass: 'crypto', measured: false },
      { isMock: true, assetClass: 'crypto', measured: true },
    ]
    expect(keep(rows)).toEqual([false, true])
  })

  it('잰 줄이 둘이면 앞줄을 남긴다 — 고르는 순서가 목록 순서에만 달린다', () => {
    const rows: Row[] = [
      { isMock: true, assetClass: 'crypto', measured: true },
      { isMock: true, assetClass: 'crypto', measured: true },
      { isMock: true, assetClass: 'crypto', measured: false },
    ]
    expect(keep(rows)).toEqual([true, false, false])
  })

  it('다 못 잰 회에도 한 줄은 남는다 — 「아직 받지 못했습니다」를 세는 쪽이 계좌를 잃지 않는다', () => {
    const rows: Row[] = [
      { isMock: true, assetClass: 'crypto', measured: false },
      { isMock: true, assetClass: 'crypto', measured: false },
    ]
    expect(keep(rows)).toEqual([true, false])
  })

  it('실계좌 코인 둘은 뭉치지 않는다 — 서로 다른 거래소 계좌다', () => {
    const rows: Row[] = [
      { isMock: false, assetClass: 'crypto', measured: true },
      { isMock: false, assetClass: 'crypto', measured: true },
    ]
    expect(keep(rows)).toEqual([true, true])
  })

  it('주식 모의 둘도 뭉치지 않는다 — 인스턴스마다 계좌가 갈린다', () => {
    const rows: Row[] = [
      { isMock: true, assetClass: 'stock', measured: true },
      { isMock: true, assetClass: 'stock', measured: true },
    ]
    expect(keep(rows)).toEqual([true, true])
  })

  it('빈 목록은 빈 마스크', () => {
    expect(keep([])).toEqual([])
    expect(sharedPaperAccountDropped([])).toBe(0)
  })
})

describe('sharedPaperAccountTotalNote — 뺀 이유를 말한다', () => {
  it('뺀 줄이 없으면 말하지 않는다', () => {
    expect(sharedPaperAccountTotalNote(0)).toBeNull()
    expect(sharedPaperAccountTotalNote(-1)).toBeNull()
  })

  it('몇 개를 뺐는지 적는다', () => {
    const note = sharedPaperAccountTotalNote(1)
    expect(note).toContain('1개')
    expect(note).toContain('코인 모의투자')
  })

  it('금지 표현을 쓰지 않는다(컴플라이언스)', () => {
    const note = sharedPaperAccountTotalNote(2) ?? ''
    for (const banned of ['자동매매', '수익보장', '일임', '투자자문']) {
      expect(note).not.toContain(banned)
    }
  })
})

/**
 * ★합계가 실제로 이 마스크를 쓰는가★
 * 위 시험들은 **규칙**을 못질할 뿐이고, 버그가 있던 자리는 그 규칙을 **안 부르던**
 * 합계 쪽이다(`totalAsset = instances.reduce(…)`). 규칙만 두고 부르는 줄이 빠지면
 * 시험은 전부 통과하는데 고객 화면의 돈은 다시 두 배가 된다 — 그 줄을 센다.
 */
describe('폰 합계가 이 한 벌을 실제로 부른다', () => {
  const src = readFileSync(join(__dirname, '..', 'store', 'instances.tsx'), 'utf-8');

  it('store 가 마스크를 만든다', () => {
    expect(src).toContain('sharedPaperAccountKeep(');
    expect(src).toContain('sharedPaperAccountKey');
  });

  it('★총 평가금액·손익이 계좌를 안 보고 그냥 더하지 않는다★', () => {
    // 종전 줄: `instances.reduce((sum, i) => sum + (i.asset || 0), 0)`
    expect(src).not.toMatch(/reduce\(\(sum, i\) => sum \+ \(i\.(asset|pnl) \|\| 0\), 0\)/);
    expect(src).toContain('sharedKeep[idx]');
  });
});
