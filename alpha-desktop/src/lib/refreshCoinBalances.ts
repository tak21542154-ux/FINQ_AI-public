/**
 * refreshCoinBalances — 거래소 잔고(`crypto-balance`)를 **다시 묻고 얹는 절차 한 벌**.
 *
 * 왜 있나(2026-09-12 조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²ᵇ¹ᵇ¹ · BACKLOG — 소스 실측):
 * 직전 조각(`9c1f53607`)이 탭줄 「전체」 옆에 「이 합계에 든 가장 오래된 값은 …시 …분
 * 기준입니다」를 달았다. 그런데 그 툴팁이 시키는 일은 **다른 화면으로 가라**였다 —
 * 「통합 대시보드를 열면 다시 읽습니다」. 매매 화면에서 그 자리에 바로 다시 묻는
 * 통로는 **0곳**이었다. 값이 늙었다고 말만 하고 고칠 손잡이를 안 준 것이다.
 *
 * 손잡이를 못 단 이유도 소스에 있었다. **대상을 고르는 규칙**(`cryptoBalanceTargets`)과
 * **얹는 규칙**(`applyCoinBalanceOutcomes`)은 이미 한 벌인데, 그 둘을 엮어 「돌면서 묻고
 * 스토어에 얹고 시각을 찍는」 **절차**는 `useInstanceHydrate` 와 `UnifiedDashboard` 안에
 * 각자 인라인이라, 세 번째로 부를 자리가 없었다. 이 파일이 그 절차다.
 *
 * ★새 판정을 한 줄도 만들지 않았다★ 대상(`cryptoBalanceTargets`) · 결과 해석
 * (`outcomeFromCryptoBalance`) · 얹기(`applyCoinBalanceOutcomes`) · 「읽었다」의 기준
 * (`succeededOutcomeIds`)은 전부 **있던 것을 그대로** 부른다. 이 파일에 새로 적으면
 * 그 순간 사본이 하나 더 생긴다 — 그것이 이 계열 조각들이 계속 고쳐 온 병이다.
 *
 * ★안 바뀐 회차는 스토어를 갈지 않는다★ `applyCoinBalanceOutcomes` 가 같은 배열
 * 참조를 돌려주면 `setInstances` 를 건너뛴다(저사양 PC 에서 매매 화면을 통째로 다시
 * 그리지 않으려는 장치다 — 부르는 쪽마다 따로 지키던 것을 여기로 모은다).
 *
 * ★못 읽은 회차는 시각을 갱신하지 않는다★ `succeededOutcomeIds` 가 고른 계좌만
 * 찍는다. 실패를 「방금 읽었다」로 적으면 늙은 값이 새 값으로 위장한다(§178).
 */
import { cryptoBalanceTargets, type CryptoBalanceTarget } from './cryptoBalanceTargets'
import {
  applyCoinBalanceOutcomes, outcomeFromCryptoBalance, succeededOutcomeIds,
} from './coinBalanceStorePatch'

/** 이 절차가 읽는 응답 모양 — `CryptoBalanceResp` 중 실제로 쓰는 두 칸만. */
export interface CryptoBalanceLike {
  total_eval_krw?: number | null
  reason?: string | null
}

/** 이 절차가 건드리는 칸만. 스토어 타입 전체를 끌어오지 않는다(테스트가 가벼워진다). */
export type RefreshableInstance = CryptoBalanceTarget & {
  id: string
  totalAsset?: number
  coinConnected?: boolean
  coinBalanceReason?: string | null
}

export interface RefreshCoinBalancesDeps<T extends RefreshableInstance> {
  /** 지금 스토어의 계좌 목록. **부를 때마다** 읽는다(응답을 기다리는 사이에 바뀔 수 있다). */
  getInstances: () => T[]
  setInstances: (rows: T[]) => void
  markCoinBalanceRead: (ids: string[], at: number) => void
  /** 한 계좌에 묻는다. 던지면 이 파일이 잡아 「못 읽음」으로 센다(사유는 지어내지 않는다). */
  fetchBalance: (backendId: number) => Promise<CryptoBalanceLike | null>
  now: () => number
  /**
   * 응답이 다 온 뒤 **아직 얹어도 되는가**. 언마운트된 화면이 스토어를 갈지 않게 하는
   * 칸이다(하이드레이트의 `cancelled` 와 같은 뜻). 없으면 늘 얹는다.
   */
  shouldApply?: () => boolean
}

export interface RefreshCoinBalancesResult {
  /** 물어본 계좌 수. 0 이면 거래소 계좌가 아예 없다 — 실패가 아니다. */
  asked: number
  /** 실제로 값을 받아 낸 계좌 수(0원도 읽은 값). */
  read: number
  /** 스토어에 얹었는가. `shouldApply` 가 막았으면 `false`. */
  applied: boolean
}

/**
 * 거래소 계좌 전부에 잔고를 다시 묻고, 결과를 스토어에 얹고, 읽은 시각을 찍는다.
 *
 * 실패한 계좌는 금액을 건드리지 않는다(마지막으로 실제 받았던 값은 남기고 사유만
 * 실린다 — `applyCoinBalanceOutcomes` 의 규약 그대로다).
 */
export async function refreshCoinBalances<T extends RefreshableInstance>(
  deps: RefreshCoinBalancesDeps<T>,
): Promise<RefreshCoinBalancesResult> {
  const targets = cryptoBalanceTargets(deps.getInstances())
  if (targets.length === 0) return { asked: 0, read: 0, applied: false }

  const outcomes = await Promise.all(
    targets.map(async (t) => {
      const resp = await deps.fetchBalance(t.backendId as number).catch(() => null)
      return outcomeFromCryptoBalance(t.id, resp)
    }),
  )
  const readIds = succeededOutcomeIds(outcomes)

  if (deps.shouldApply && !deps.shouldApply()) {
    return { asked: targets.length, read: readIds.length, applied: false }
  }

  const cur = deps.getInstances()
  const patched = applyCoinBalanceOutcomes(cur, outcomes)
  if (patched !== cur) deps.setInstances(patched)
  deps.markCoinBalanceRead(readIds, deps.now())
  return { asked: targets.length, read: readIds.length, applied: true }
}
