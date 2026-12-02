/**
 * 자동으로 붙는 계좌 이름이 **모순되지 않는지** 못질한다.
 *
 * 2026-09-16 실측 — 시험 계정으로 증권사 = 「모의투자」를 고르고 이름을 비운 채
 * 등록했더니 만들어진 이름이 이랬다:
 *
 *     '모의투자 실전' — 계좌가 등록되었습니다
 *
 * 한 이름 안에 **모의**와 **실전**이 같이 있다. 계좌 목록에서 고객이 가장 먼저
 * 알아야 하는 것이 「이게 진짜 돈인가」인데, 그 자리에 서로 반대인 두 낱말이
 * 붙어 있었다.
 *
 * 까닭은 이름을 **화면 토글**(`isMock`)로 지었기 때문이다. 국내주식 「모의투자」
 * 브로커는 토글과 **무관하게** 언제나 가상으로 체결되는데(같은 화면이 스스로
 * 그렇게 적는다), 토글이 꺼져 있으니 「실전」이 붙었다.
 */
import { describe, it, expect } from 'vitest';
import { autoInstanceName, hasContradictoryMode } from './instanceAutoName';
import { isAlwaysPaperBroker, paperFieldPlan } from './paperMode';

/** 화면이 부르는 것과 같은 꼴로 한 번에 짓는다. */
function nameFor(args: {
  brokerLabel: string;
  assetClass: any;
  brokerId: string;
  conn?: 'openapi' | 'ocx';
  isMock: boolean;
}): string {
  const plan = paperFieldPlan(args.assetClass, args.conn ?? 'openapi', args.brokerId, args.isMock);
  return autoInstanceName({
    brokerLabel: args.brokerLabel,
    paper: plan.paper != null,
    alwaysPaper: isAlwaysPaperBroker(args.assetClass, args.brokerId),
  });
}

describe('★「모의」와 「실전」이 한 이름에 같이 있지 않다★', () => {
  it('실측한 그 회차 — 모의투자 브로커 · 토글 꺼짐', () => {
    const name = nameFor({
      brokerLabel: '모의투자', assetClass: 'stock', brokerId: 'mock', isMock: false,
    });
    expect(name).not.toBe('모의투자 실전');
    expect(hasContradictoryMode(name)).toBe(false);
  });

  it('토글을 켜도 마찬가지다', () => {
    const name = nameFor({
      brokerLabel: '모의투자', assetClass: 'stock', brokerId: 'mock', isMock: true,
    });
    expect(hasContradictoryMode(name)).toBe(false);
  });

  it('언제나 가상인 브로커는 이름을 덧붙이지 않는다 — 「모의투자 모의」도 군더더기다', () => {
    expect(nameFor({
      brokerLabel: '모의투자', assetClass: 'stock', brokerId: 'mock', isMock: false,
    })).toBe('모의투자');
  });
});

describe('실계좌·모의 구분은 그대로 남는다', () => {
  it('키움 · 토글 꺼짐 → 실전', () => {
    expect(nameFor({
      brokerLabel: '키움증권', assetClass: 'stock', brokerId: 'kiwoom', isMock: false,
    })).toBe('키움증권 실전');
  });

  it('키움 · 토글 켜짐 → 모의', () => {
    expect(nameFor({
      brokerLabel: '키움증권', assetClass: 'stock', brokerId: 'kiwoom', isMock: true,
    })).toBe('키움증권 모의');
  });

  it('업비트 · 토글 꺼짐 → 실전', () => {
    expect(nameFor({
      brokerLabel: '업비트', assetClass: 'crypto', brokerId: 'upbit', isMock: false,
    })).toBe('업비트 실전');
  });

  it('★국내주식 HTS(OCX) + 모의 토글★ 그때도 가상이라 「모의」다', () => {
    expect(nameFor({
      brokerLabel: '키움증권', assetClass: 'stock', brokerId: 'kiwoom', conn: 'ocx', isMock: true,
    })).toBe('키움증권 모의');
  });
});

describe('§178 — ★모르면 지어내지 않는다★', () => {
  it('증권사 이름이 비어 있으면 상태만 적는다', () => {
    expect(autoInstanceName({ brokerLabel: '', paper: true, alwaysPaper: false })).toBe('모의');
    expect(autoInstanceName({ brokerLabel: '   ', paper: false, alwaysPaper: false })).toBe('실전');
  });

  it('이름이 비어 있는데 언제나모의여도 «빈 이름» 을 내지 않는다', () => {
    expect(autoInstanceName({ brokerLabel: '', paper: true, alwaysPaper: true })).toBe('모의');
  });

  it('앞뒤 공백은 정리한다', () => {
    expect(autoInstanceName({ brokerLabel: '  키움증권  ', paper: false, alwaysPaper: false }))
      .toBe('키움증권 실전');
  });
});

describe('모순 판정 자체', () => {
  it('실제로 모순을 잡는다', () => {
    expect(hasContradictoryMode('모의투자 실전')).toBe(true);
    expect(hasContradictoryMode('가상 실계좌')).toBe(true);
  });

  it('한쪽만 있으면 모순이 아니다', () => {
    expect(hasContradictoryMode('키움증권 실전')).toBe(false);
    expect(hasContradictoryMode('키움증권 모의')).toBe(false);
    expect(hasContradictoryMode('모의투자')).toBe(false);
    expect(hasContradictoryMode('')).toBe(false);
  });
});

describe('이 시험이 실제로 무엇을 잡는지(변이 확인)', () => {
  it('종전 규칙(토글만 본다)이면 「모의투자 실전」이 나온다', () => {
    const brokerLabel = '모의투자';
    const isMock = false;
    const before = `${brokerLabel} ${isMock ? '모의' : '실전'}`;   // ← 옛 코드 그대로
    expect(before).toBe('모의투자 실전');
    expect(hasContradictoryMode(before)).toBe(true);

    // 지금 규칙은 그 이름을 내지 않는다.
    expect(nameFor({ brokerLabel, assetClass: 'stock', brokerId: 'mock', isMock })).not.toBe(before);
  });
});
