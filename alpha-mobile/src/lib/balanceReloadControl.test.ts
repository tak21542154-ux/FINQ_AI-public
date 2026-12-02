import { describe, it, expect } from 'vitest';
import {
  RELOAD_HIDDEN_LOADING,
  RELOAD_HIDDEN_NO_INSTANCE,
  RELOAD_LABEL,
  balanceReloadControl,
} from './balanceReloadControl';
import { buyableState } from './buyableCash';
import { sellableState } from './sellableQty';

describe('balanceReloadControl — 언제 [다시 조회] 를 내보이는가', () => {
  it('읽고 나면 내보인다 — 낡을 수 있는 수는 다시 잴 수 있어야 한다', () => {
    expect(balanceReloadControl({ loading: false, instanceId: 7 })).toEqual({
      kind: 'shown',
      label: RELOAD_LABEL,
    });
  });

  it('재는 중에는 숨긴다 — 정정/취소 탭이 세운 규칙 그대로다', () => {
    expect(balanceReloadControl({ loading: true, instanceId: 7 })).toEqual({
      kind: 'hidden',
      why: RELOAD_HIDDEN_LOADING,
    });
  });

  it('계좌가 없으면 숨긴다 — 눌러도 아무 일도 안 하는 버튼을 두지 않는다', () => {
    expect(balanceReloadControl({ loading: false, instanceId: null })).toEqual({
      kind: 'hidden',
      why: RELOAD_HIDDEN_NO_INSTANCE,
    });
  });

  it('재는 중이면서 계좌도 없으면 「재는 중」이 이긴다', () => {
    expect(balanceReloadControl({ loading: true, instanceId: null }).kind).toBe('hidden');
  });

  it('글자는 정정/취소 탭과 같은 한 벌이다', () => {
    expect(RELOAD_LABEL).toBe('다시 조회');
  });
});

describe('실패한 조회야말로 다시 재야 한다', () => {
  it('매수가능 금액 조회가 실패했을 때 [다시 조회] 가 보인다', () => {
    const s = buyableState({
      loading: false,
      loaded: false,
      error: new Error('network'),
      raw: null,
      instanceId: 7,
    });
    expect(s.kind).toBe('failed');
    expect(balanceReloadControl({ loading: s.kind === 'loading', instanceId: 7 }).kind).toBe(
      'shown',
    );
  });

  it('보유 수량 조회가 실패했을 때도 보인다', () => {
    const s = sellableState({
      loading: false,
      loaded: false,
      error: new Error('network'),
      raw: null,
      code: '000390',
      instanceId: 7,
    });
    expect(s.kind).toBe('failed');
    expect(balanceReloadControl({ loading: s.kind === 'loading', instanceId: 7 }).kind).toBe(
      'shown',
    );
  });

  it('중지된 계좌(금액을 못 낸 갈래)에서도 보인다 — 가동시키고 다시 재면 된다', () => {
    const s = buyableState({
      loading: false,
      loaded: true,
      error: null,
      raw: { available_cash: null, reason: 'not_running' },
      instanceId: 7,
    });
    expect(s.kind).toBe('unknown');
    expect(balanceReloadControl({ loading: s.kind === 'loading', instanceId: 7 }).kind).toBe(
      'shown',
    );
  });

  it('조회 중인 상태에서는 두 탭 모두 숨는다', () => {
    const buy = buyableState({
      loading: true,
      loaded: false,
      error: null,
      raw: null,
      instanceId: 7,
    });
    const sell = sellableState({
      loading: true,
      loaded: false,
      error: null,
      raw: null,
      code: '000390',
      instanceId: 7,
    });
    expect(buy.kind).toBe('loading');
    expect(sell.kind).toBe('loading');
    expect(balanceReloadControl({ loading: true, instanceId: 7 }).kind).toBe('hidden');
  });
});
