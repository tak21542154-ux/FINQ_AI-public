/**
 * refreshCoinBalances — 「다시 묻고 얹는 절차」 한 벌을 표로 못박는다.
 *
 * 이 파일이 지키는 약속(2026-09-12 조각 ᵃ²ᵇ¹ᵇ¹):
 * - 거래소 계좌에만 묻는다(주식은 이 라우트가 없다).
 * - 못 읽은 회차는 **시각을 갱신하지 않는다** — 늙은 값이 새 값으로 위장하지 않는다(§178).
 * - 안 바뀐 회차는 `setInstances` 를 부르지 않는다(저사양 PC — 매매 화면 재렌더 방지).
 * - 응답이 다 온 뒤 화면이 사라졌으면(`shouldApply` false) 스토어를 갈지 않는다.
 * - 한 계좌가 던져도 나머지는 읽는다.
 */
import { describe, it, expect, vi } from 'vitest'
import { refreshCoinBalances, type RefreshableInstance } from './refreshCoinBalances'

function harness(rows: RefreshableInstance[]) {
  let instances = rows
  const setInstances = vi.fn((next: RefreshableInstance[]) => { instances = next })
  const markCoinBalanceRead = vi.fn()
  return {
    getInstances: () => instances,
    setInstances,
    markCoinBalanceRead,
    now: () => 1_700_000_000_000,
    get instances() { return instances },
  }
}

const coin = (id: string, backendId: number, extra: Partial<RefreshableInstance> = {}): RefreshableInstance =>
  ({ id, backendId, brokerType: 'upbit', assetClass: 'crypto', totalAsset: 0, ...extra })

describe('refreshCoinBalances', () => {
  it('거래소 계좌에만 묻고, 읽은 값을 얹고, 그 시각을 찍는다', async () => {
    const h = harness([
      coin('c1', 11),
      { id: 's1', backendId: 22, brokerType: 'kis', assetClass: 'stock' },
    ])
    const fetchBalance = vi.fn(async () => ({ total_eval_krw: 1_234, reason: null }))
    const r = await refreshCoinBalances({ ...h, fetchBalance })

    expect(fetchBalance).toHaveBeenCalledTimes(1)
    expect(fetchBalance).toHaveBeenCalledWith(11)
    expect(r).toEqual({ asked: 1, read: 1, applied: true })
    expect(h.instances.find((i) => i.id === 'c1')!.totalAsset).toBe(1_234)
    expect(h.instances.find((i) => i.id === 'c1')!.coinConnected).toBe(true)
    expect(h.markCoinBalanceRead).toHaveBeenCalledWith(['c1'], 1_700_000_000_000)
  })

  it('0원도 읽은 값이다 — 시각이 찍힌다', async () => {
    const h = harness([coin('c1', 11)])
    const r = await refreshCoinBalances({ ...h, fetchBalance: async () => ({ total_eval_krw: 0, reason: null }) })
    expect(r.read).toBe(1)
    expect(h.markCoinBalanceRead).toHaveBeenCalledWith(['c1'], 1_700_000_000_000)
  })

  it('못 읽으면 금액을 건드리지 않고 시각도 갱신하지 않는다 — 사유만 실린다', async () => {
    const h = harness([coin('c1', 11, { totalAsset: 500, coinConnected: true })])
    const r = await refreshCoinBalances({
      ...h,
      fetchBalance: async () => ({ total_eval_krw: null, reason: 'no_keys' }),
    })
    expect(r).toEqual({ asked: 1, read: 0, applied: true })
    const row = h.instances[0]
    expect(row.totalAsset).toBe(500)          // 실제로 받았던 값은 남긴다
    expect(row.coinConnected).toBe(false)
    expect(row.coinBalanceReason).toBe('no_keys')
    expect(h.markCoinBalanceRead).toHaveBeenCalledWith([], 1_700_000_000_000)
  })

  it('호출이 던진 계좌는 사유를 지어내지 않고, 나머지 계좌는 그대로 읽는다', async () => {
    const h = harness([coin('c1', 11), coin('c2', 12, { brokerType: 'binance', assetClass: 'futures' })])
    const fetchBalance = vi.fn(async (id: number) => {
      if (id === 11) throw new Error('network')
      return { total_eval_krw: 777, reason: null }
    })
    const r = await refreshCoinBalances({ ...h, fetchBalance })
    expect(r).toEqual({ asked: 2, read: 1, applied: true })
    expect(h.instances.find((i) => i.id === 'c1')!.coinBalanceReason).toBeNull()
    expect(h.instances.find((i) => i.id === 'c2')!.totalAsset).toBe(777)
    expect(h.markCoinBalanceRead).toHaveBeenCalledWith(['c2'], 1_700_000_000_000)
  })

  it('값이 그대로면 setInstances 를 부르지 않는다(재렌더 방지)', async () => {
    const h = harness([coin('c1', 11, { totalAsset: 100, coinConnected: true, coinBalanceReason: null })])
    await refreshCoinBalances({ ...h, fetchBalance: async () => ({ total_eval_krw: 100, reason: null }) })
    expect(h.setInstances).not.toHaveBeenCalled()
    // 그래도 «언제 읽었는지» 는 갱신된다 — 값이 같다고 안 읽은 것이 아니다.
    expect(h.markCoinBalanceRead).toHaveBeenCalledWith(['c1'], 1_700_000_000_000)
  })

  it('거래소 계좌가 없으면 아무것도 묻지 않고 스토어도 건드리지 않는다', async () => {
    const h = harness([{ id: 's1', backendId: 22, brokerType: 'kis', assetClass: 'stock' }])
    const fetchBalance = vi.fn()
    const r = await refreshCoinBalances({ ...h, fetchBalance })
    expect(fetchBalance).not.toHaveBeenCalled()
    expect(r).toEqual({ asked: 0, read: 0, applied: false })
    expect(h.setInstances).not.toHaveBeenCalled()
    expect(h.markCoinBalanceRead).not.toHaveBeenCalled()
  })

  it('응답이 온 뒤 화면이 사라졌으면 스토어를 갈지 않는다', async () => {
    const h = harness([coin('c1', 11)])
    const r = await refreshCoinBalances({
      ...h,
      fetchBalance: async () => ({ total_eval_krw: 1, reason: null }),
      shouldApply: () => false,
    })
    expect(r).toEqual({ asked: 1, read: 1, applied: false })
    expect(h.setInstances).not.toHaveBeenCalled()
    expect(h.markCoinBalanceRead).not.toHaveBeenCalled()
  })

  it('backendId 가 없는 로컬 전용 계좌에는 묻지 않는다', async () => {
    const h = harness([{ id: 'local', backendId: null, brokerType: 'upbit', assetClass: 'crypto' }])
    const fetchBalance = vi.fn()
    const r = await refreshCoinBalances({ ...h, fetchBalance })
    expect(fetchBalance).not.toHaveBeenCalled()
    expect(r.asked).toBe(0)
  })
})
