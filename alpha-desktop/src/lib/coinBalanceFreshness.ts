/**
 * coinBalanceFreshness — 탭줄 「전체」 합계가 **언제 읽은 값인지** 말하는 판정.
 *
 * 왜 있나(2026-09-12 조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²ᵇ¹ᵇ · BACKLOG 「실계좌 매매 최종 검증」 —
 * 소스 실측):
 * - 거래소 잔고(`crypto-balance`)를 읽는 자리는 넷이고, 그중 **매매 화면에서 도는 것은
 *   하나도 없다**. `useInstanceHydrate` 는 deps 가 `[setInstances, recompute]` 라
 *   **마운트 때 한 번**이고, 30초 폴링은 `UnifiedDashboard` 가 떠 있을 때만 돈다.
 *   나머지 둘(`Step2Broker`·`InstanceAddModal`)은 계좌를 만들 때 한 번이다.
 * - 그래서 고객이 매매 화면을 켜 놓고 몇 시간 매매하면, 맨 위 「전체」 숫자는 **앱을
 *   켤 때 읽은 값 그대로** 서 있는데 화면에는 그 사실이 한 글자도 없었다(§178 —
 *   지난 값을 지금 값처럼).
 * - 기존 `⚠`(`staleAssetBarNote`)은 이 경우를 **못 잡는다**. 그 판정은 서버가 준
 *   «사유»가 있을 때만 켜지는데, 한 번 성공한 뒤로 아무도 다시 안 물어본 계좌에는
 *   사유가 없다. 못 읽은 것이 아니라 **안 읽은 것**이라 둘은 다른 사실이다.
 *
 * ★영속 이야기는 사실이 아니었다★ BACKLOG 가 적어 둔 「persist 가 `totalAsset` 을
 * 담으므로 앱을 껐다 켜면 …」 은 소스와 다르다 — `useAppStore` 의 `partialize` 는
 * `instanceOrder`·`favoriteInstanceIds` **둘만** 담는다(`useAppStore.ts:464`).
 * 재시작하면 금액은 0 에서 다시 시작한다. 실제로 남아 있는 구멍은 **한 세션 안에서
 * 늙는 값**이고, 이 파일이 그것만 말한다.
 *
 * ★모르면 아무 말도 하지 않는다★ 읽은 시각이 없는 계좌는 세지 않는다. 「언제인지
 * 모른다」를 경고로 바꾸면 정상인 계좌까지 의심하게 만든다.
 *
 * ★2026-09-12 조각 ᵃ²ᵇ¹ᵇ² — 주식 계좌도 이제 이 판정에 든다★ 처음 이 파일이 생겼을 때는
 * 거래소 잔고 갈래(`crypto-balance`)에만 읽은 시각이 있었고, 주식은 「모르는 계좌」로
 * 빠졌다. 그래서 **주식만 쓰는 고객에게는 이 말이 영영 안 나왔다** — 백엔드 스냅샷이
 * 끊겨도 탭줄의 「전체」는 몇 시간 전 숫자 그대로 서 있었다. 이제 WS `instance_sync` 의
 * 도착 시각을 `instanceSyncAt` 에 적으므로 두 갈래가 같은 자로 재진다. 다만 **다시 읽는
 * 방법은 갈래마다 다르다** — 아래 `refreshable` 을 보라.
 *
 * ★표기를 또 만들지 않는다★ 시:분과 경과 문구는 `dataFreshness` 한 벌을 그대로 쓴다.
 */
import { elapsedText, hhmm } from './dataFreshness'

/**
 * 이만큼 지난 값이면 「언제 읽은 것인지」를 말한다.
 *
 * 근거: 통합 대시보드 폴링은 **30초**(`UnifiedDashboard.tsx:310` `setVisibleInterval(load, 30_000)`)다. 10분은 그
 * 20배라, 화면을 잠깐 옮겼다 오는 정상 동작을 낡았다고 단정하지 않는다.
 * 수익추이 탭이 쓰는 `PROFIT_STALE_AFTER_MS` 와 같은 크기로 맞춘다 — 한 앱에서
 * 「낡았다」의 기준이 화면마다 다르면 고객이 어느 쪽을 믿을지 알 수 없다.
 */
export const COIN_BALANCE_STALE_AFTER_MS = 10 * 60 * 1000

/** 합계에 실제로 들어간 계좌 한 줄. `measured` 는 `assetMeasured` 결과 그대로 태운다. */
export interface CoinBalanceAgeRow {
  id: string
  /** 이 계좌의 금액이 「전체」 합에 들어갔는가. 안 들어간 계좌의 나이는 말할 것이 없다. */
  measured: boolean
  /**
   * 이 계좌의 금액을 **그 자리에서 다시 물어** 볼 수 있는가(거래소 잔고 갈래인가).
   *
   * 왜 필요한가(2026-09-12 조각 ᵃ²ᵇ¹ᵇ²): 주식 계좌의 금액은 백엔드 스냅샷
   * (WS `instance_sync`)으로만 온다 — 탭줄 버튼이 부르는 `refreshCoinBalances` 는 그
   * 계좌를 **한 건도 건드리지 않는다**. 가장 오래된 값이 그런 계좌인데 「눌러서 지금
   * 다시 읽을 수 있습니다」라고 적으면, 눌러도 아무 일이 없는 손잡이를 약속하는 것이다.
   */
  refreshable: boolean
}

/**
 * 이 «화면» 이 가장 오래된 그 값을 다시 읽는 방법. 문장의 마지막 한 마디를 정한다.
 *
 * 왜 갈라야 하나(2026-09-12 조각 ᵃ²ᵇ¹ᵇ²ᶜ): 같은 판정을 두 화면이 쓰는데 **손잡이가
 * 다르다.** 매매 화면 탭줄은 그 표시 자체가 버튼이라 「눌러서 지금 다시 읽을 수
 * 있습니다」가 사실이지만, 통합 대시보드에는 누를 것이 없다 — 대신 화면이 떠 있는
 * 동안 스스로 다시 읽는다(`UnifiedDashboard.tsx` 의 `setVisibleInterval(load, 30_000)`).
 * 한 문장을 양쪽에 그대로 쓰면 **없는 버튼을 약속**하게 된다(§178).
 *
 *  - `'button'` — 이 표시가 곧 버튼이다(기본값 · 탭줄).
 *  - `'auto'`   — 이 화면이 보이는 동안 스스로 다시 읽는다(통합 대시보드).
 *
 * 가장 오래된 값이 다시 물을 수 없는 갈래(`refreshable: false`)면 둘 다 쓰이지 않는다 —
 * 그때는 어느 화면이든 **왜 안 바뀌는지**만 적는다.
 */
export type CoinBalanceRefreshBy = 'button' | 'auto'

export interface CoinBalanceAgeNote {
  /** 툴팁에 그대로 띄울 한 줄. */
  text: string
  /** 가장 오래된 읽기 시각(ms). 호출부가 색·정렬에 쓸 수 있게 같이 준다. */
  oldestAt: number
  /** 그 «가장 오래된» 계좌를 다시 물어 볼 수 있는가. 호출부가 손잡이를 줄지 정한다. */
  oldestRefreshable: boolean
}

/**
 * 합계에 든 거래소 계좌 중 **가장 오래 전에 읽은 것**을 기준으로 한 줄을 만든다.
 *
 * ★가장 오래된 것을 고른다★ 평균이나 최근값을 쓰면 「방금 읽었다」로 들리는데,
 * 합계 안에는 그보다 훨씬 늙은 값이 섞여 있을 수 있다. 합을 믿어도 되는 정도는
 * 가장 낡은 재료가 정한다.
 *
 * @param rows      지금 화면의 계좌 줄(합에 들어갔는지 포함).
 * @param readAt    계좌 id → 거래소 잔고를 **성공해서 읽은** 시각(ms). 없으면 없는 대로.
 * @param now       지금(ms).
 * @returns 할 말이 없으면 `null` — 그때 탭줄은 종전과 한 픽셀도 다르지 않다.
 */
export function coinBalanceAgeNote(args: {
  rows: CoinBalanceAgeRow[]
  readAt: Record<string, number>
  now: number
  staleAfterMs?: number
  /** 이 화면이 다시 읽는 방법. 안 주면 종전대로 「눌러서」 — 탭줄 문장이 그대로다. */
  refreshBy?: CoinBalanceRefreshBy
}): CoinBalanceAgeNote | null {
  const { rows, readAt, now, staleAfterMs = COIN_BALANCE_STALE_AFTER_MS, refreshBy = 'button' } = args
  let oldestAt: number | null = null
  let oldestRefreshable = false
  for (const r of rows) {
    if (!r.measured) continue
    const at = readAt[r.id]
    if (at == null || !Number.isFinite(at)) continue
    if (oldestAt === null || at < oldestAt) {
      oldestAt = at
      oldestRefreshable = r.refreshable
    }
  }
  if (oldestAt === null) return null
  // 시계가 뒤로 간 회차(절전 복귀·시간 동기화)를 '미래에 읽었다' 로 말하지 않는다.
  const elapsed = Math.max(0, now - oldestAt)
  if (elapsed < staleAfterMs) return null
  return {
    oldestAt,
    oldestRefreshable,
    text:
      `이 합계에 든 계좌 중 가장 오래된 값은 ${hhmm(oldestAt)} 기준입니다`
      + ` — ${elapsedText(elapsed)} 전에 읽었습니다.`
      // ★이 문장은 화면이 실제로 할 수 있는 일만 말한다★ (2026-09-12 조각 ᵃ²ᵇ¹ᵇ¹·ᵃ²ᵇ¹ᵇ²)
      //   종전에는 「통합 대시보드를 열면 다시 읽습니다」라고 **다른 화면으로** 보냈다.
      //   이제 이 표시 자체가 버튼이라 그 자리에서 다시 묻는다 — 문장도 같이 바꿨다.
      //   그런데 그 버튼은 **거래소 잔고 갈래만** 다시 묻는다. 가장 오래된 값이 백엔드
      //   스냅샷으로 오는 계좌(주식 등)면 눌러도 그 값은 안 바뀐다 — 그래서 그때는
      //   손잡이를 약속하는 대신 **왜 안 바뀌는지**를 적는다(§178).
      //   ★화면마다 손잡이가 다르다★ (2026-09-12 조각 ᵃ²ᵇ¹ᵇ²ᶜ) 통합 대시보드에는 누를
      //   것이 없고 화면이 떠 있는 동안 스스로 다시 읽는다 — 그쪽에 「눌러서」를 그대로
      //   내면 없는 버튼을 약속하는 것이다(`refreshBy`).
      + (oldestRefreshable
        ? (refreshBy === 'auto'
          ? ` 이 화면이 보이는 동안 스스로 다시 읽습니다 — 창이 가려져 있으면 멈춥니다.`
          : ` 눌러서 지금 다시 읽을 수 있습니다.`)
        : ` 이 값은 서버가 보내 주는 것이라 앱에서 다시 읽을 수 없습니다`
          + ` — 계좌가 멈춰 있거나 서버 연결이 끊기면 갱신되지 않습니다.`),
  }
}
