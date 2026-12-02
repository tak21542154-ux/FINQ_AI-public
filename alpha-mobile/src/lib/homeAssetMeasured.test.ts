/**
 * 홈의 「내 투자」가 **«잰 0원»과 «아직 못 잼»을 같은 글자로 말하지 않는지** 못질한다.
 *
 * ── 실측(2026-09-16 · 에뮬레이터 + 운영 API) ───────────────────────────────
 * 시험 계정으로 모의투자 계좌를 하나 만들고 홈에 돌아왔더니 큰 글씨로 「0원」.
 * 그런데 계좌를 만들 때 화면은 「가상자금 1,000만원으로 시작합니다」라고 약속했고
 * 그 돈은 실제로 있다:
 *     GET /api/account/summary   → cash_balance: 10,000,000
 * 0원인 까닭은 홈이 읽는 곳이 달라서다:
 *     GET /api/instances/sync-cache → { "instances": {}, "total_asset": 0 }
 * 한 번도 가동한 적이 없어 스냅샷이 없고, 그 «없음»이 0 으로 접혀 있었다.
 *
 * ★기존 `syncFreshness` 로는 안 잡힌다★ 그쪽 `never` 갈래는 `syncingCount > 0`
 * 일 때만 본다 — 계좌가 «중지» 면 `idle` 이라 한 글자도 안 띄운다. 이 회차가 그것이다.
 */
import { describe, it, expect } from 'vitest';
import {
  homeAssetMeasure,
  ASSET_PLACEHOLDER,
  ASSET_NOT_MEASURED_RUNNING,
  ASSET_NOT_MEASURED_STOPPED,
} from './homeAssetMeasured';

describe('★한 번도 못 받았으면 숫자를 그리지 않는다★', () => {
  it('실측한 그 회차 — 계좌 1개, 가동 0, 스냅샷 없음', () => {
    const m = homeAssetMeasure({ lastSyncAt: 0, runningCount: 0 });
    expect(m.kind).toBe('never');
    expect(m.kind === 'never' && m.note).toBe(ASSET_NOT_MEASURED_STOPPED);
  });

  it('중지 상태면 «가동하면 표시된다» 고 말한다', () => {
    const m = homeAssetMeasure({ lastSyncAt: 0, runningCount: 0 });
    expect(m.kind === 'never' && m.note).toContain('가동');
  });

  it('가동 중인데 아직 못 받았으면 «불러오는 중» 이다 — 다른 말이다', () => {
    const m = homeAssetMeasure({ lastSyncAt: 0, runningCount: 1 });
    expect(m.kind).toBe('never');
    expect(m.kind === 'never' && m.note).toBe(ASSET_NOT_MEASURED_RUNNING);
    expect(ASSET_NOT_MEASURED_RUNNING).not.toBe(ASSET_NOT_MEASURED_STOPPED);
  });

  it('자리표시자가 「0원」이 아니다', () => {
    expect(ASSET_PLACEHOLDER).not.toContain('0');
    expect(ASSET_PLACEHOLDER).not.toContain('원');
  });
});

describe('★진짜 0원인 고객의 숫자를 가리지 않는다★ — 여기가 더 중요하다', () => {
  it('한 번이라도 받았으면 «잰 값» 이다 — 0원이어도 그린다', () => {
    expect(homeAssetMeasure({ lastSyncAt: 1758000000, runningCount: 0 }).kind).toBe('measured');
  });

  it('가동 중이고 받은 적 있으면 당연히 measured', () => {
    expect(homeAssetMeasure({ lastSyncAt: 1758000000, runningCount: 2 }).kind).toBe('measured');
  });

  it('아주 오래된 스냅샷도 «받은 적 있음» 이다 — 낡음은 다른 판정이 말한다', () => {
    expect(homeAssetMeasure({ lastSyncAt: 1, runningCount: 0 }).kind).toBe('measured');
  });
});

describe('§178 — ★모르는 값으로 단정하지 않는다★', () => {
  it('lastSyncAt 이 없으면 못 잰 것으로 본다', () => {
    expect(homeAssetMeasure({ lastSyncAt: null, runningCount: 0 }).kind).toBe('never');
    expect(homeAssetMeasure({ lastSyncAt: undefined, runningCount: 0 }).kind).toBe('never');
  });

  it('숫자가 아니거나 음수여도 못 잰 것으로 본다', () => {
    expect(homeAssetMeasure({ lastSyncAt: NaN, runningCount: 0 }).kind).toBe('never');
    expect(homeAssetMeasure({ lastSyncAt: -5, runningCount: 0 }).kind).toBe('never');
    expect(homeAssetMeasure({ lastSyncAt: 'x' as any, runningCount: 0 }).kind).toBe('never');
  });

  it('가동 수를 모르면 «중지» 쪽 문구를 쓴다 — 「불러오는 중」이라고 기다리게 하지 않는다', () => {
    const m = homeAssetMeasure({ lastSyncAt: 0, runningCount: null });
    expect(m.kind === 'never' && m.note).toBe(ASSET_NOT_MEASURED_STOPPED);
  });
});

describe('문구 자체', () => {
  it('고장·오류로 읽히는 말이 없다 — 잘못된 것이 아니다', () => {
    for (const t of [ASSET_NOT_MEASURED_RUNNING, ASSET_NOT_MEASURED_STOPPED]) {
      expect(t).not.toMatch(/오류|실패|고장|점검 중/);
    }
  });

  it('금액을 지어내지 않는다 — 두 문구 어디에도 숫자가 없다', () => {
    for (const t of [ASSET_NOT_MEASURED_RUNNING, ASSET_NOT_MEASURED_STOPPED]) {
      expect(t).not.toMatch(/\d/);
    }
  });
});

describe('이 시험이 실제로 무엇을 잡는지(변이 확인)', () => {
  it('종전 동작이었다면 큰 글씨가 「0원」이었다', () => {
    const totalAsset = 0;                       // 스냅샷이 없어 0 으로 접힌 값
    const before = `${totalAsset.toLocaleString()}원`;
    expect(before).toBe('0원');
    // 지금 판정은 그 자리를 숫자로 그리지 않는다.
    expect(homeAssetMeasure({ lastSyncAt: 0, runningCount: 0 }).kind).toBe('never');
  });

  it('«합계가 0이면 숨긴다» 로 잘못 만들면 진짜 0원 고객이 사라진다', () => {
    // 돈을 다 뺀 계좌는 0원이 «맞다». 그 사람은 measured 여야 한다.
    expect(homeAssetMeasure({ lastSyncAt: 1758000000, runningCount: 1 }).kind).toBe('measured');
  });
});
