import { describe, it, expect } from 'vitest';
import { systemTradingStatusView } from './systemTradingStatus';

const inst = (status: string) => ({ status });

describe('systemTradingStatusView', () => {
  it('가동 중인 계좌가 있으면 실행 중으로 켠다', () => {
    const v = systemTradingStatusView({ instances: [inst('running'), inst('stopped')] });
    expect(v.tone).toBe('on');
    expect(v.active).toBe(true);
    expect(v.text).toBe('시스템트레이딩 실행 중 · 가동 1/2');
  });

  it('★계좌가 있어도 하나도 안 돌면 실행 중이라 말하지 않는다★ (고치기 전 화면이 여기서 거짓말했다)', () => {
    const v = systemTradingStatusView({ instances: [inst('stopped'), inst('paused'), inst('error')] });
    expect(v.tone).toBe('off');
    expect(v.active).toBe(false);
    expect(v.text).toBe('시스템트레이딩 중지됨 · 가동 0/3');
    expect(v.actionText).toBe('계좌 관리');
  });

  it('연결된 계좌가 없으면 실행 중이 아니라 계좌부터 말한다', () => {
    const v = systemTradingStatusView({ instances: [] });
    expect(v.tone).toBe('none');
    expect(v.active).toBe(false);
    expect(v.text).toBe('시스템트레이딩 중지됨 · 연결된 계좌 없음');
    expect(v.actionText).toBe('계좌 연결');
  });

  it('조회에 실패하면 "모른다" 로 낸다 — 중지됨으로 단정하지 않는다', () => {
    const v = systemTradingStatusView({ instances: [], error: 'Network request failed' });
    expect(v.tone).toBe('unknown');
    expect(v.active).toBe(false);
    expect(v.text).toBe('시스템트레이딩 상태를 확인하지 못했습니다');
    expect(v.actionText).toBe('다시 시도');
  });

  it('읽는 중에는 확인 중이라고 말한다', () => {
    const v = systemTradingStatusView({ instances: [], loading: true });
    expect(v.tone).toBe('loading');
    expect(v.active).toBe(false);
    expect(v.actionText).toBe('');
  });

  it('★데이터가 플래그보다 우선★ 목록을 이미 받았으면 error 가 남아 있어도 도는 계좌를 숨기지 않는다', () => {
    const v = systemTradingStatusView({
      instances: [inst('running')],
      error: '이전 새로고침 실패',
      loading: true,
    });
    expect(v.tone).toBe('on');
    expect(v.active).toBe(true);
  });

  it('status 가 비어 있으면 가동으로 세지 않는다', () => {
    const v = systemTradingStatusView({ instances: [{ status: undefined }, { status: null }] });
    expect(v.tone).toBe('off');
    expect(v.text).toBe('시스템트레이딩 중지됨 · 가동 0/2');
  });
});

describe('systemTradingStatusView — 「가동」으로 세어졌지만 주문이 못 나가는 계좌 (BACKLOG ⓖ-5)', () => {
  // `brokerSupport` 가 막는 id 셋. 어댑터가 생기면 그 파일 한 곳이 바뀌고 여기도 같이 풀린다.
  const dead = (status: string, broker_type = 'yuanta') => ({ status, broker_type });
  const live = (status: string, broker_type = 'kiwoom') => ({ status, broker_type });

  it('가동으로 세어진 계좌가 전부 못 나가면 초록으로 칠하지 않는다', () => {
    const v = systemTradingStatusView({ instances: [dead('running')] });
    expect(v.tone).toBe('blind');
    expect(v.active).toBe(false);
    expect(v.blind).toBe(1);
    expect(v.text).toBe('시스템트레이딩 매매 안 됨 · 가동 1/1 ⛔');
    expect(v.actionText).toBe('계좌 관리');
  });

  it('★「가동」의 뜻은 바뀌지 않았다★ 분자·분모는 그대로다 — 계좌 탭과 숫자가 갈리면 안 된다', () => {
    const v = systemTradingStatusView({ instances: [dead('running'), dead('running'), live('stopped')] });
    expect(v.text).toContain('가동 2/3');
  });

  it('일부만 못 나가면 초록은 켜되 표식을 남긴다', () => {
    const v = systemTradingStatusView({ instances: [live('running'), dead('running')] });
    expect(v.tone).toBe('on');
    expect(v.active).toBe(true);
    expect(v.blind).toBe(1);
    expect(v.text).toBe('시스템트레이딩 실행 중 · 가동 2/2 ⛔');
  });

  it('멀쩡한 계좌만 돌면 표식이 붙지 않는다 (문구 회귀)', () => {
    const v = systemTradingStatusView({ instances: [live('running'), live('stopped')] });
    expect(v.tone).toBe('on');
    expect(v.blind).toBe(0);
    expect(v.text).toBe('시스템트레이딩 실행 중 · 가동 1/2');
    expect(v.text).not.toContain('⛔');
  });

  it('★멈춰 있는 미연동 계좌는 세지 않는다★ 「가동」이 아닌 것을 못 나간다고 말하지 않는다', () => {
    const v = systemTradingStatusView({ instances: [live('running'), dead('stopped')] });
    expect(v.tone).toBe('on');
    expect(v.blind).toBe(0);
    expect(v.text).toBe('시스템트레이딩 실행 중 · 가동 1/2');
  });

  it('★§178 — 모르는 증권사는 죽었다고 세지 않는다★', () => {
    const v = systemTradingStatusView({
      instances: [{ status: 'running', broker_type: '처음보는증권사' }, { status: 'running' }],
    });
    expect(v.tone).toBe('on');
    expect(v.active).toBe(true);
    expect(v.blind).toBe(0);
  });

  it('거래소(nxt)·KB 도 같은 판정 한 벌로 걸린다', () => {
    for (const id of ['nxt', 'kb', 'yuanta', ' Yuanta ']) {
      const v = systemTradingStatusView({ instances: [{ status: 'running', broker_type: id }] });
      expect(v.tone, id).toBe('blind');
      expect(v.blind, id).toBe(1);
    }
  });

  it('가동이 0 이면 못 나가는 계좌가 있어도 「중지됨」이 우선이다 (문구 회귀)', () => {
    const v = systemTradingStatusView({ instances: [dead('stopped'), dead('error')] });
    expect(v.tone).toBe('off');
    expect(v.blind).toBe(0);
    expect(v.text).toBe('시스템트레이딩 중지됨 · 가동 0/2');
  });

  it('계좌가 0개인 갈래들은 blind 0 을 낸다 (모름을 사고로 만들지 않는다)', () => {
    expect(systemTradingStatusView({ instances: [], error: 'x' }).blind).toBe(0);
    expect(systemTradingStatusView({ instances: [], loading: true }).blind).toBe(0);
    expect(systemTradingStatusView({ instances: [] }).blind).toBe(0);
  });

  it('★PC 와 같은 계좌를 두고 같은 말을 한다★ 초록을 켜는 조건이 어긋나지 않는다', () => {
    // PC `systemRunStateView` 는 blind === running 인 회에 active=false 다.
    const onlyDead = systemTradingStatusView({ instances: [dead('running'), dead('running')] });
    expect(onlyDead.active).toBe(false);
    const mixed = systemTradingStatusView({ instances: [dead('running'), live('running')] });
    expect(mixed.active).toBe(true);
  });
});

describe('홈 한 줄 — 해외주식 IBKR·Schwab·TD 도 「매매 안 됨」으로 센다 (BACKLOG ㋐-3′ᵃ¹ᵖ)', () => {
  // 판정이 `brokerSupport` 한 벌이라 이 파일은 0줄 변경으로 같이 낫는다. 못박아 둔다.
  it('그 셋만 가동 중이면 초록으로 칠하지 않는다', () => {
    for (const id of ['ibkr', 'schwab', 'tdameritrade']) {
      const v = systemTradingStatusView({ instances: [{ status: 'running', broker_type: id }] });
      expect(v.tone, id).toBe('blind');
      expect(v.active, id).toBe(false);
      expect(v.blind, id).toBe(1);
      expect(v.text, id).toBe('시스템트레이딩 매매 안 됨 · 가동 1/1 ⛔');
    }
  });

  it('붙는 계좌가 하나라도 같이 돌면 실행 중이다 — 근거 없이 끄지 않는다', () => {
    const v = systemTradingStatusView({
      instances: [{ status: 'running', broker_type: 'ibkr' }, { status: 'running', broker_type: 'kiwoom' }],
    });
    expect(v.active).toBe(true);
    expect(v.blind).toBe(1);
  });
});
