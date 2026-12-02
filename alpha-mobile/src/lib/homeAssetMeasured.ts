/**
 * 홈의 「내 투자」 큰 숫자가 **잰 값인지 아직 못 잰 것인지** 가른다 (2026-09-16).
 *
 * ── 왜 생겼나(에뮬레이터 + 운영 API 실측) ──────────────────────────────────
 * 시험 계정으로 모의투자 계좌를 하나 만들고 홈에 돌아왔더니:
 *
 *     내 투자                      모의투자 실전 ›
 *     0원
 *     오늘 +0원 (+0.00%)
 *     ● 시스템트레이딩 중지됨 · 가동 0/1      계좌 관리 ›
 *
 * 그런데 계좌를 만들 때 화면은 이렇게 약속했다 —
 * 「가상자금 **1,000만원**으로 시작합니다」. 그리고 그 돈은 **실제로 있다**:
 *
 *     GET /api/account/summary → cash_balance: 10,000,000
 *
 * 0원인 까닭은 홈 카드가 읽는 곳이 다르기 때문이다 —
 *
 *     GET /api/instances/sync-cache → { "instances": {}, "total_asset": 0 }
 *
 * 인스턴스가 **한 번도 가동된 적이 없어** 스냅샷이 없다. 그 없음이 `asset: 0`
 * 으로 접혀 큰 글씨 「0원」이 됐다. **잰 값이 0인 것이 아니라 아직 못 잰 것**인데
 * 화면은 둘을 같은 글자로 말했다(§178).
 *
 * ★기존 판정으로는 안 잡힌다★ `syncFreshness` 에 `never` 갈래가 이미 있지만
 * 그 함수는 `syncingCount > 0` 일 때만 본다 — 계좌가 **중지** 상태면 `idle` 이라
 * 아무 말도 하지 않는다. 지금이 딱 그 회차다.
 *
 * ★계좌 요약(1,000만원)을 대신 그리지 않는다★ 그건 **다른 값**이다(계좌 전체 vs
 * 이 인스턴스). 다른 숫자를 가져다 채우면 그거야말로 지어내는 것이다.
 */

export type HomeAssetMeasure =
  /** 스냅샷을 받은 적이 있다 — 숫자를 그대로 그린다(0원이어도 «잰» 0원이다). */
  | { kind: 'measured' }
  /** 한 번도 못 받았다 — 숫자 대신 「—」와 사유를 적는다. */
  | { kind: 'never'; note: string };

/** 아직 못 잰 자리에 적는 말. */
export const ASSET_NOT_MEASURED_RUNNING =
  '자산을 불러오는 중입니다 — 가동 직후에는 잠시 걸릴 수 있습니다.';
export const ASSET_NOT_MEASURED_STOPPED =
  '계좌를 가동하면 자산이 표시됩니다.';

/** 숫자 자리에 그릴 글자. 「0원」을 지어내지 않는다. */
export const ASSET_PLACEHOLDER = '—';

/**
 * @param lastSyncAt   인스턴스들이 스냅샷을 **받은** 가장 최근 시각(초). 0 = 한 번도 못 받음.
 * @param runningCount 지금 가동 중인 인스턴스 수.
 */
export function homeAssetMeasure(args: {
  lastSyncAt: number | null | undefined;
  runningCount: number | null | undefined;
}): HomeAssetMeasure {
  const at = Number(args.lastSyncAt);
  // ★받은 적이 있으면 그 값이 무엇이든 «잰 값» 이다★ 진짜로 0원인 고객의 숫자를
  //   가리지 않는다(돈을 다 뺀 계좌는 0원이 맞다).
  if (Number.isFinite(at) && at > 0) return { kind: 'measured' };

  const running = Number(args.runningCount);
  const isRunning = Number.isFinite(running) && running > 0;
  return {
    kind: 'never',
    note: isRunning ? ASSET_NOT_MEASURED_RUNNING : ASSET_NOT_MEASURED_STOPPED,
  };
}
