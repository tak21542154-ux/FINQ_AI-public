/**
 * 백엔드 계좌 목록(row) ↔ 로컬 스토어의 `TradingInstance` 를 한 벌로 합치는 규약.
 *
 * ★왜 따로 냈나(2026-09-17 · BACKLOG ˢʳˢ-c¹ᵃ)★ 이 합치기는 `useInstanceHydrate` 의
 * `.then()` 안에 인라인이어서 **부를 자리가 마운트 한 번뿐**이었다. 그래서 계좌 목록을
 * 읽다 실패하면 고객이 다시 읽을 길이 «앱 재시작» 뿐이었다(매매 화면이 조건부 렌더라
 * 로그아웃 말고는 재마운트가 없다 — 그 사실은 종전 훅의 주석이 이미 적어 두었다).
 * 판정 규약은 종전 그대로 옮겨 왔다. **바뀐 것은 부를 수 있는 자리의 수뿐이다.**
 */

import { brokerAssetClass, type AssetClass, type TradingInstance } from '../types'
import { brokerLabel } from './brokerBrand'
import { mockPersistedAsset } from './mockPersistedAsset'

/** 합치기에 필요한 백엔드 row 한 벌 — `api/backend.InstanceResponse` 가 그대로 들어맞는다. */
export interface InstanceRowLike {
  id: number
  name: string
  broker_type: string
  asset_class?: string
  connection_type?: 'openapi' | 'ocx'
  account_no: string
  is_mock: boolean
  status: string
  stop_notice?: string
  // 서버가 통째로 실어 보내는 인스턴스 설정. 여기 `mock_state` 가 들어 있어
  // **멎은 모의 계좌의 마지막 평가금액**을 읽을 수 있다(`mockPersistedAsset`).
  config?: Record<string, unknown> | null
}

/**
 * 서버 목록을 로컬 기록 위에 얹는다 — 서버가 쥔 사실만 갈아 끼우고 나머지는 보존한다.
 *
 * @param rows  서버가 준 계좌 목록
 * @param local 지금 스토어에 있는 목록
 * @returns 화면에 그대로 넣을 새 목록(백엔드에 없는 로컬 전용 계좌는 뒤에 보존).
 */
export function mergeInstanceRows(
  rows: ReadonlyArray<InstanceRowLike>,
  local: ReadonlyArray<TradingInstance>,
): TradingInstance[] {
  // 백엔드 row → TradingInstance 매핑 (account_no + broker_type 으로 로컬 매칭)
  const merged: TradingInstance[] = rows.map((r) => {
    const existing = local.find(
      (l) => l.backendId === r.id ||
        (l.brokerType === r.broker_type && l.accountNo === r.account_no),
    )
    const ac: AssetClass = (r.asset_class as AssetClass | undefined)
      ?? brokerAssetClass(r.broker_type)
    return {
      id: existing?.id ?? `inst_${r.id}`,
      backendId: r.id,
      name: r.name,
      brokerType: r.broker_type,
      // ★이름을 모를 때 내부 id 를 그대로 넣지 않는다★ 예전엔 `r.broker_type` 을
      // 그대로 담아, 재설치·다른 PC 처럼 로컬 기록이 없는 상태에서 계좌 목록을
      // 받으면 화면에 «mock» 이 그대로 나갔다(PC 온보딩이 직접 만든 모의투자
      // 계좌다). `brokerLabel` 은 아는 이름만 적고 모르면 id 를 그대로 돌려주므로
      // 지어내는 이름은 늘지 않는다.
      brokerName: existing?.brokerName ?? brokerLabel(r.broker_type),
      assetClass: ac,
      // 연결 방식은 서버가 쥔 사실이다 — 못 받은 회에는 **지우지 않고** 알던
      // 값을 그대로 둔다(§178: 모르는 것과 'openapi 다' 는 다른 말이다).
      connectionType: r.connection_type ?? existing?.connectionType,
      accountNo: r.account_no,
      isMock: r.is_mock,
      status: (r.status as TradingInstance['status']) || 'stopped',
      // ★멎은 모의투자 계좌도 이제 «마지막으로 잰» 금액을 세운다 (2026-09-18 · BACKLOG ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹)★
      //   백엔드 동기화 루프는 `running`·`paused` 만 돌아, [정지] 한 모의 계좌의
      //   평가금액은 영영 안 왔다 — 화면은 늘 「아직 받지 못했습니다」였다. 그런데
      //   서버는 `config['mock_state'].snapshots` 에 **그때 실시세로 잰 값**을 이미
      //   실어 보내고 있었다(`mockPersistedAsset` 의 머리말).
      //   ★이미 아는 값을 덮지 않는다★ 이번 세션에 동기화를 한 번이라도 받았거나
      //   (`assetSynced`) 이미 0 아닌 금액을 쥐고 있으면 **그쪽이 더 최신**이다.
      //   ★시각 없이는 안 세운다★ 금액과 `mockAssetAsOf` 는 한 벌로만 들어간다 —
      //   화면이 「지금 값이 아님」을 말할 근거가 곧 이 시각이다(§178).
      totalAsset: existing?.totalAsset ?? 0,
      todayProfit: existing?.todayProfit ?? 0,
      todayProfitRate: existing?.todayProfitRate ?? 0,
      runningStrategies: existing?.runningStrategies ?? 0,
      // 이미 받아 둔 스냅샷 여부는 목록 재조회로 잃지 않는다.
      pnlSynced: existing?.pnlSynced,
      assetSynced: existing?.assetSynced,
      coinConnected: existing?.coinConnected,
      // 사유도 같이 보존한다 — `coinConnected` 만 남기면 목록을 다시 받은 순간
      // 「못 읽었다」는 사실만 남고 **왜** 가 사라져, 탭줄 `⚠` 가 근거 없이
      // 조용히 없어진다(둘은 한 벌로만 뜻이 있다).
      coinBalanceReason: existing?.coinBalanceReason,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      // 서버가 말없이 정정한 정지를 고객에게 알리는 한 줄. 서버 문장 그대로
      // 쓴다(앱에서 만들지 않는다 — 폰과 같은 한 벌). 빈 문자열은 undefined 로
      // 눕혀서 화면이 '있음/없음' 하나만 보게 한다.
      stopNotice: r.stop_notice || undefined,
    }
  })
  for (const m of merged) {
    if (m.assetSynced === true || (m.totalAsset || 0) !== 0) continue
    const row = rows.find((r) => r.id === m.backendId)
    const persisted = row ? mockPersistedAsset(row) : null
    if (!persisted) continue
    m.totalAsset = persisted.totalAsset
    m.mockAssetAsOf = persisted.asOf
  }
  // 백엔드에 없는 로컬 전용 인스턴스는 보존 (오프라인 모의)
  const preservedLocal = local.filter(
    (l) => !merged.some(
      (m) => m.backendId === l.backendId && m.backendId !== undefined,
    ) && l.backendId === undefined,
  )
  return [...merged, ...preservedLocal]
}
