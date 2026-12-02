import { describe, it, expect } from 'vitest';
import {
  homeInstanceAlert,
  HOME_INSTANCE_ALERT_ROUTE,
  HOME_INSTANCE_ALERT_NAME_MAX,
} from './homeInstanceAlert';
import { INSTANCE_LIST_WHERE } from './instanceStartGuide';

describe('homeInstanceAlert — 홈이 「매매가 돌지 않는 계좌」를 말하는 규칙', () => {
  it('말할 것이 없으면 아무것도 그리지 않는다', () => {
    expect(homeInstanceAlert([])).toBeNull();
    expect(
      homeInstanceAlert([
        { name: '코인봇1', broker_type: 'upbit', stop_notice: '' },
        { name: '주식1', broker_type: 'kiwoom' },
      ]),
    ).toBeNull();
  });

  it('★목록을 못 받았으면 침묵한다★ 셀 근거가 없는 것을 「이상 없음」으로도 사고로도 말하지 않는다', () => {
    expect(homeInstanceAlert(null)).toBeNull();
    expect(homeInstanceAlert(undefined)).toBeNull();
    expect(homeInstanceAlert('' as never)).toBeNull();
  });

  it('★사유가 없는 정지에는 아무 말도 하지 않는다★ 고객이 직접 멈춘 것이다', () => {
    // 공백만 있는 stop_notice 도 사유가 아니다.
    expect(
      homeInstanceAlert([{ name: '코인봇1', broker_type: 'upbit', stop_notice: '   ' }]),
    ).toBeNull();
  });

  it('서버가 적어 준 사유를 한 글자도 바꾸지 않고 그대로 싣는다(계좌 1개)', () => {
    const reason = '서버가 재시작되어 실행이 사라졌습니다. 미체결 주문과 포지션을 직접 확인해 주세요.';
    const a = homeInstanceAlert([
      { name: '코인봇1', broker_type: 'upbit', stop_notice: reason },
    ]);
    expect(a).not.toBeNull();
    expect(a!.count).toBe(1);
    expect(a!.title).toBe('매매가 돌지 않는 계좌 1개');
    expect(a!.sub).toBe(`코인봇1 · ${reason}`);
    expect(a!.sub).toContain(reason);
  });

  it('어댑터가 없는 증권사 계좌도 센다 — 상태는 「실행중」이라도 매매는 0건이다', () => {
    const a = homeInstanceAlert([{ name: '넥스트', broker_type: 'nxt' }]);
    expect(a).not.toBeNull();
    expect(a!.count).toBe(1);
    expect(a!.sub.startsWith('넥스트 · ')).toBe(true);
    // 계좌 탭 카드가 쓰는 문장과 같은 한 벌이다(홈에서 새로 짓지 않는다).
    expect(a!.sub).toContain('대체거래소');
  });

  it('★같은 계좌를 두 번 세지 않는다★ stop_notice 가 있으면 그쪽 사유 하나만 쓴다', () => {
    const a = homeInstanceAlert([
      { name: '넥스트', broker_type: 'nxt', stop_notice: '시작에 실패했습니다.' },
    ]);
    expect(a!.count).toBe(1);
    expect(a!.sub).toBe('넥스트 · 시작에 실패했습니다.');
  });

  it('여럿이면 이름만 세우고 전문은 계좌 목록으로 보낸다 — 사유 하나로 나머지를 가리지 않는다', () => {
    const a = homeInstanceAlert([
      { name: '코인봇1', broker_type: 'upbit', stop_notice: '가' },
      { name: '주식1', broker_type: 'kiwoom', stop_notice: '나' },
      { name: '정상', broker_type: 'upbit' },
    ]);
    expect(a!.count).toBe(2);
    expect(a!.title).toBe('매매가 돌지 않는 계좌 2개');
    expect(a!.sub).toBe('코인봇1, 주식1 · 「시스템」 탭 › 「인스턴스」 에서 각 계좌의 사유를 확인해 주세요.');
  });

  it(`이름은 ${HOME_INSTANCE_ALERT_NAME_MAX}개까지만 늘어놓고 나머지는 「외 N개」로 센다`, () => {
    const rows = ['가', '나', '다', '라', '마'].map((n) => ({
      name: n, broker_type: 'upbit', stop_notice: '멈춤',
    }));
    const a = homeInstanceAlert(rows);
    expect(a!.count).toBe(5);
    expect(a!.sub).toBe('가, 나, 다 외 2개 · 「시스템」 탭 › 「인스턴스」 에서 각 계좌의 사유를 확인해 주세요.');
  });

  it('이름이 비면 증권사 이름으로 적는다 — 빈 칸을 그리지 않는다', () => {
    const a = homeInstanceAlert([{ name: '  ', broker_type: 'upbit', stop_notice: '멈춤' }]);
    expect(a!.sub.startsWith(' · ')).toBe(false);
    expect(a!.sub.endsWith(' · 멈춤')).toBe(true);
  });

  it('배너가 가는 곳은 사유 전문과 [시작]·[삭제] 가 있는 계좌 목록이다', () => {
    expect(HOME_INSTANCE_ALERT_ROUTE).toBe('/(tabs)/instances');
  });

  // ★조각 ᵈʳᵛ-o¹ᵇ⁵ — 안내가 가리키는 이름이 «배너가 실제로 가는 화면» 과 같아야 한다★
  //   종전에는 「계좌 탭」 이라고 적어 놓고 「인스턴스」 화면으로 갔다. 시킨 대로
  //   하단 「계좌」 탭에 간 고객은 잔고만 보고 사유를 끝내 못 찾았다.
  it('★이 조각의 알맹이★ 「계좌 탭」 을 더는 가리키지 않는다', () => {
    const a = homeInstanceAlert([
      { name: '가', broker_type: 'upbit', stop_notice: '멈춤' },
      { name: '나', broker_type: 'kiwoom', stop_notice: '멈춤' },
    ]);
    expect(a!.sub).not.toContain('계좌 탭');
    expect(a!.sub).toContain(INSTANCE_LIST_WHERE);
  });

  it('★넓혀 말하지 않는다★ 팔라거나 재시작하라는 말도, 손실을 단정하는 말도 없다', () => {
    const a = homeInstanceAlert([
      { name: '코인봇1', broker_type: 'upbit', stop_notice: '멈춤' },
      { name: '주식1', broker_type: 'kiwoom', stop_notice: '멈춤' },
    ]);
    const all = `${a!.title} ${a!.sub}`;
    for (const w of ['손실', '매도', '매수', '재시작하세요', '수익']) {
      expect(all).not.toContain(w);
    }
  });
});
