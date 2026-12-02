/**
 * 계좌 목록 «다시 읽기» — 2026-09-17 · BACKLOG ˢʳˢ-c¹ᵃ.
 *
 * 여기서 못질하는 것: 읽었을 때만 「확인하지 못했다」가 지워지는가 · 못 읽은 것을
 * '계좌 0개' 로 만들지 않는가 · 다시 읽은 목록이 처음 읽은 목록과 **같은 규약**으로
 * 얹히는가(훅과 한 벌인 `mergeInstanceRows`).
 */
import { describe, it, expect, vi } from 'vitest'
import { reloadInstancesWith } from './reloadInstances'
import { mergeInstanceRows } from './mergeInstanceRows'
import type { TradingInstance } from '../types'

const ROW = {
  id: 7, name: '한국투자 실계좌', broker_type: 'kis', account_no: '5001',
  is_mock: false, status: 'stopped',
}

const LOCAL: TradingInstance[] = [{
  id: 'inst_7', backendId: 7, name: '한국투자 실계좌', brokerType: 'kis',
  brokerName: '한국투자증권', assetClass: 'stock', accountNo: '5001', isMock: false,
  status: 'running', totalAsset: 1234, todayProfit: 0, todayProfitRate: 0,
  runningStrategies: 2, createdAt: '2026-09-01T00:00:00.000Z',
}]

function harness(fetchRows: () => Promise<unknown>) {
  let instances = LOCAL
  let error: string | null = '인스턴스 목록을 불러오지 못했습니다 — 서버 응답 없음'
  const recompute = vi.fn()
  return {
    get instances() { return instances },
    get error() { return error },
    recompute,
    deps: {
      fetchRows: fetchRows as never,
      getLocal: () => instances,
      setInstances: (l: TradingInstance[]) => { instances = l; error = null },
      setLoadError: (r: string | null) => { error = r },
      recompute,
    },
  }
}

describe('읽었으면 — 사유를 지우고 상태를 갈아 끼운다', () => {
  it('서버가 준 status 가 로컬을 이긴다(계좌는 실은 stopped 였다)', async () => {
    const h = harness(async () => [ROW])
    const r = await reloadInstancesWith(h.deps)
    expect(r.error).toBeNull()
    expect(r.instances?.[0].status).toBe('stopped')
    expect(h.error).toBeNull()
    expect(h.recompute).toHaveBeenCalledTimes(1)
  })

  it('이미 받아 둔 로컬 스냅샷은 잃지 않는다 — 훅과 같은 규약이다', async () => {
    const h = harness(async () => [ROW])
    const r = await reloadInstancesWith(h.deps)
    expect(r.instances?.[0].totalAsset).toBe(1234)
    expect(r.instances?.[0].runningStrategies).toBe(2)
    // 같은 입력이면 훅이 쓰는 것과 **글자 하나까지 같은 결과**여야 한다.
    expect(r.instances?.[0]).toEqual(mergeInstanceRows([ROW], LOCAL)[0])
  })
})

describe('★못 읽은 것은 «계좌 0개» 가 아니다(§178)★', () => {
  it('던지면 목록을 손대지 않고 사유만 새로 적는다', async () => {
    const h = harness(async () => { throw new Error('ECONNREFUSED') })
    const r = await reloadInstancesWith(h.deps)
    expect(r.instances).toBeNull()
    expect(r.error).toContain('ECONNREFUSED')
    expect(h.instances).toBe(LOCAL) // 그대로다 — 비우지 않는다
    expect(h.error).toContain('ECONNREFUSED')
    expect(h.recompute).not.toHaveBeenCalled()
  })

  it('null 을 돌려주는 것도 실패다 — 「계좌가 사라졌다」로 보이지 않게', async () => {
    const h = harness(async () => null)
    const r = await reloadInstancesWith(h.deps)
    expect(r.instances).toBeNull()
    expect(h.instances).toBe(LOCAL)
    expect(h.error).toBeTruthy()
  })

  it('진짜 0개는 0개로 받는다 — 빈 배열은 실패가 아니다', async () => {
    const h = harness(async () => [])
    const r = await reloadInstancesWith(h.deps)
    expect(r.error).toBeNull()
    expect(r.instances).toEqual([])
  })
})
