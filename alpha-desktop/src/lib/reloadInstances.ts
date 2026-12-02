/**
 * PC — 계좌 목록을 **지금 다시 읽는다**. (2026-09-17 · BACKLOG ˢʳˢ-c¹ᵃ)
 *
 * ★고치는 것★ 종전에 계좌 목록을 읽는 자리는 `useInstanceHydrate` 하나뿐이었고, 그것은
 * 매매 화면 마운트 때 한 번 돈다. 자동 재시도를 다 쓰고도 실패하면 스토어에 사유만
 * 남고(`instancesLoadError`), **다시 부를 길이 앱 재시작뿐**이었다 — 부팅 토스트의
 * [다시 시도] 는 그 토스트가 사라진 뒤에는 누를 데가 없다. 폰에는 재개 경고 자리에
 * [계좌 다시 확인] 이 있는데(`instsEpoch`) PC 에는 그것이 없었다.
 *
 * ★합치는 규약은 훅과 «같은 한 벌»이다★ `mergeInstanceRows` 를 훅에서 그대로 꺼냈고
 * 둘이 같은 것을 부른다 — 다시 읽은 목록이 처음 읽은 목록과 다른 규칙으로 얹히면,
 * 「다시 확인」이 오히려 화면을 어긋나게 만든다.
 *
 * ★모르는 것을 지우지 않는다(§178)★ 읽기에 **성공했을 때만** 사유를 지운다. 실패하면
 * 사유를 새로 적고 목록은 손대지 않는다 — 못 읽은 것은 '계좌 0개' 가 아니다.
 */

import { listInstances } from '../api/backend'
import { hydrateFailMessage } from './bootProgressBus'
import { mergeInstanceRows, type InstanceRowLike } from './mergeInstanceRows'
import type { TradingInstance } from '../types'

export interface ReloadInstancesResult {
  /** 읽었으면 새 목록, 못 읽었으면 `null`(빈 배열이 아니다 — 0개와 구분한다). */
  instances: TradingInstance[] | null
  /** 못 읽었으면 그 사유, 읽었으면 `null`. */
  error: string | null
}

export interface ReloadInstancesDeps {
  fetchRows: () => Promise<InstanceRowLike[] | null | undefined>
  getLocal: () => TradingInstance[]
  setInstances: (list: TradingInstance[]) => void
  setLoadError: (reason: string | null) => void
  recompute?: () => void
  /** 실패 사유 문장 — 기본값은 부팅 토스트와 같은 한 벌이다. */
  failMessage?: (err: unknown) => string
}

/** 한 번 읽어서 스토어에 얹는다 — 재시도는 하지 않는다(고객이 누른 한 번이다). */
export async function reloadInstancesWith(
  deps: ReloadInstancesDeps,
): Promise<ReloadInstancesResult> {
  const fail = deps.failMessage ?? hydrateFailMessage
  try {
    const rows = await deps.fetchRows()
    // 목록을 못 받은 것은 '계좌 0개' 가 아니다 — 훅과 같은 판정이다.
    if (!rows) throw new Error('서버가 목록을 주지 않았습니다')
    const next = mergeInstanceRows(rows, deps.getLocal())
    deps.setInstances(next)
    // 읽었으면 「확인하지 못했다」를 지운다 — 읽은 계좌를 두고 모른다고 말하지 않는다.
    deps.setLoadError(null)
    deps.recompute?.()
    return { instances: next, error: null }
  } catch (err) {
    const reason = fail(err)
    deps.setLoadError(reason)
    return { instances: null, error: reason }
  }
}

/** 스토어·API 에 실제로 물린 한 벌 — 화면은 이것만 부르면 된다. */
export async function reloadInstancesNow(store: {
  getState: () => {
    instances: TradingInstance[]
    setInstances: (list: TradingInstance[]) => void
    setInstancesLoadError: (reason: string | null) => void
    recomputeDashboard?: () => void
  }
}): Promise<ReloadInstancesResult> {
  const s = store.getState()
  return reloadInstancesWith({
    fetchRows: listInstances,
    getLocal: () => store.getState().instances,
    setInstances: s.setInstances,
    setLoadError: s.setInstancesLoadError,
    recompute: s.recomputeDashboard,
  })
}
