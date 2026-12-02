/**
 * cryptoBalanceTargets — `GET /api/instances/{id}/crypto-balance` 를 **누구에게 묻는가**
 * 한 벌.
 *
 * 왜 있나(2026-09-05 조각 ㋿¹⁹⁰ · BACKLOG 의 조각 ㋿¹⁷³″ 가 「어느 쪽이 맞는지는
 * 백엔드가 선물 인스턴스에 무엇을 주는지 **재고 나서** 정하라」고 못박은 자리다):
 *
 * 같은 앱 안에서 **판정이 두 벌이었다.**
 *  · `UnifiedDashboard.tsx` — `crypto`|`spot`|`futures` 전부에 묻는다.
 *  · `useInstanceHydrate.ts` — `m.assetClass === 'crypto'` 만 묻는다.
 *
 * 그래서 바이낸스·바이비트·OKX·탭비트(`futures`) · 바이낸스현물·코인베이스·크라켄·
 * 쿠코인(`spot`) 계좌는 **앱을 켠 직후 잔고를 아예 안 물었다.** 하이드레이트가
 * 채우는 `totalAsset`·`coinConnected` 가 비어 있으니 매매화면 탭줄 「전체」와 통합
 * 대시보드 KPI 가 그 계좌를 「아직 받지 못했습니다」로 셌다. 남은 경로는 백엔드
 * 동기화 스냅샷 하나뿐인데, `run_instance_sync_loop` 은 `running`·`paused` 인
 * 인스턴스만 돌린다(`app/services/instance_sync_engine.py`) — **중지된 글로벌
 * 거래소 계좌는 그 값이 영영 오지 않았다.**
 *
 * 이제 셋 다 묻는 것이 맞다. 근거는 백엔드 소스다(추측 0건):
 *  · 라우트가 `if ac not in ("crypto", "spot", "futures")` 로 넓어졌다(조각 ㋿¹⁸⁸).
 *  · 글로벌 갈래는 인스턴스 키로 임시 어댑터를 열므로 **중지된 계좌도** 답한다.
 *  · 모의(paper) 계좌는 서버가 `_empty("mock_adapter")` 로 값을 내지 않는다
 *    (조각 ㋿¹⁸⁹) — 하드코딩 5,000 USDT 가 실잔고로 새지 않는다(§178).
 *
 * ★통화는 섞이지 않는다★ 합계는 `sumByCurrency` → `scheduledCurrency(assetClass)` 가
 * KRW/USD 를 갈라 세고 `spot`·`futures` 는 USD 다(`instanceBarSummary.ts`) — 여기서
 * 실어 보내는 값에 환율을 곱하지 않는다.
 *
 * ★새 판정을 만들지 않았다★ 자산군 술어는 이미 `types/index.ts` 의
 * `isCoinAssetClass`(TradingScreen·StatusBar 가 쓰는 그 한 벌)다.
 */
import { brokerAssetClass, isCoinAssetClass, type AssetClass } from '../types'

/** 그 라우트가 **실제로 서비스하는** 자산군인가. */
export function hasCryptoBalanceRoute(ac: AssetClass | undefined): boolean {
  return isCoinAssetClass(ac)
}

/** 잔고를 물을 수 있는 최소 조건 — 자산군 + 백엔드 id. */
export type CryptoBalanceTarget = {
  backendId?: number | null
  assetClass?: AssetClass
  brokerType: string
}

/**
 * 잔고를 물을 인스턴스만 고른다.
 *
 * `assetClass` 가 비어 있으면 브로커에서 추론한다 — 백엔드 목록이 `asset_class` 를
 * 안 실어 준 옛 행이 그때만 조용히 빠지는 일이 없어야 한다(대시보드가 이미 쓰던 규칙).
 */
export function cryptoBalanceTargets<T extends CryptoBalanceTarget>(rows: T[]): T[] {
  return rows.filter(
    (r) => r.backendId != null && hasCryptoBalanceRoute(r.assetClass ?? brokerAssetClass(r.brokerType)),
  )
}
