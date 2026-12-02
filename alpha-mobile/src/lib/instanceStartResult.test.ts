import { describe, expect, it } from 'vitest';
import { instanceStartVerdict } from './instanceStartResult';

describe('instanceStartVerdict — 200 을 성공으로 읽지 않는다', () => {
  it('started 면 실제로 떴다 — 목록을 가동중으로 바꾼다', () => {
    const v = instanceStartVerdict({ status: 'started', instance_id: 3 } as never);
    expect(v.running).toBe(true);
    expect(v.text).toContain('시작했습니다');
  });

  it('already_running 도 돌고 있는 것이 사실이다', () => {
    const v = instanceStartVerdict({ status: 'already_running' });
    expect(v.running).toBe(true);
    expect(v.text).toContain('이미 가동 중');
  });

  it('error 면 켜지지 않았다 — 서버 사유를 그대로 옮긴다', () => {
    const v = instanceStartVerdict({ status: 'error', reason: '증권사/거래소 연결 실패: 401' });
    expect(v.running).toBe(false);
    expect(v.title).toBe('시작 실패');
    expect(v.text).toContain('매매가 시작되지 않았습니다');
    expect(v.text).toContain('증권사/거래소 연결 실패: 401');
  });

  it('사유가 없거나 공백이면 지어내지 않는다', () => {
    expect(instanceStartVerdict({ status: 'error' }).text).not.toContain('사유:');
    expect(instanceStartVerdict({ status: 'error', reason: '   ' }).text).not.toContain('사유:');
  });

  it('모르는 응답을 성공으로 읽지 않는다 — 모른다고 말한다', () => {
    const v = instanceStartVerdict({ status: 'queued' });
    expect(v.running).toBe(false);
    expect(v.text).toContain('queued');
    expect(v.text).toContain('알 수 없습니다');
  });

  it('본문이 없어도(null·undefined) 가동중으로 바꾸지 않는다', () => {
    expect(instanceStartVerdict(null).running).toBe(false);
    expect(instanceStartVerdict(undefined).running).toBe(false);
    expect(instanceStartVerdict({}).running).toBe(false);
  });

  it('★넓혀 말하지 않는다★ 주문이 나갔을 수도 있다고 하지 않는다', () => {
    const v = instanceStartVerdict({ status: 'error', reason: 'x' });
    expect(v.text).not.toContain('주문이 나갔');
  });

  it('PC 와 같은 문구다 — 같은 계좌를 두 화면이 다르게 말하지 않는다', () => {
    // 데스크톱 `alpha-desktop/src/lib/instanceStartResult.ts` 와 같은 문장.
    expect(instanceStartVerdict({ status: 'started' }).text).toBe('인스턴스를 시작했습니다.');
    expect(instanceStartVerdict({ status: 'already_running' }).text).toBe(
      '이미 가동 중인 인스턴스입니다.',
    );
  });
});

describe('instanceStartVerdict — 켜지긴 했는데 «곧 꺼질» 자리 (2026-09-17)', () => {
  // 백엔드 `scheduler.market_closed_start_note` 가 만드는 한 줄. 여기서는 짓지 않는다.
  const NOTE =
    '오늘 장이 마감되어 지금은 매매 엔진이 도는 시간이 아닙니다 — 매매 엔진은 ' +
    "평일 09:05~15:20(KST)에만 돕니다. 방금 켠 실행은 곧 스스로 끝나고 목록이 '중지' 로 " +
    '돌아갑니다(서버 이상이 아닙니다).';

  it('★핵심★ 켠 것은 사실이라 running 은 유지하되 «말없이» 넘어가지 않는다', () => {
    const v = instanceStartVerdict({ status: 'started', market_note: NOTE });
    expect(v.running).toBe(true);
    expect(v.ok).toBe(false);
  });

  it('서버가 준 한 줄을 그대로 옮긴다 — 화면이 문장을 짓지 않는다', () => {
    const v = instanceStartVerdict({ status: 'started', market_note: NOTE });
    expect(v.text).toContain('시작했습니다');
    expect(v.text).toContain(NOTE);
  });

  it('★요일·시각을 폰이 다시 계산하지 않는다★ 시간표 글자는 서버 쪽지에서만 온다', () => {
    const v = instanceStartVerdict({ status: 'started', market_note: '아무 말' });
    expect(v.text).toBe('인스턴스를 시작했습니다. 아무 말');
    expect(v.text).not.toContain('09:05');
  });

  it('제목이 「시작」에 머물지 않는다 — 알림 제목만 보고 닫아도 사실이 남는다', () => {
    const v = instanceStartVerdict({ status: 'started', market_note: NOTE });
    expect(v.title).not.toBe('시작');
    expect(v.title).toContain('중지');
  });

  it('장중(쪽지 없음)에는 종전 그대로다 — 한 글자도 달라지지 않는다', () => {
    const v = instanceStartVerdict({ status: 'started' });
    expect(v.ok).toBe(true);
    expect(v.title).toBe('시작');
    expect(v.text).toBe('인스턴스를 시작했습니다.');
  });

  it('구버전 백엔드·빈 문자열이면 아무 말도 덧붙이지 않는다', () => {
    for (const note of [null, undefined, '', '   ']) {
      const v = instanceStartVerdict({ status: 'started', market_note: note });
      expect(v.ok).toBe(true);
      expect(v.text).toBe('인스턴스를 시작했습니다.');
    }
  });

  it('실패 갈래는 쪽지가 와도 켜진 것이 아니다', () => {
    const v = instanceStartVerdict({ status: 'error', reason: 'x', market_note: NOTE });
    expect(v.running).toBe(false);
    expect(v.ok).toBe(false);
  });

  it('PC 와 같은 문장이다 — 같은 계좌를 폰과 PC 가 다르게 말하지 않는다', () => {
    // 데스크톱 `alpha-desktop/src/lib/instanceStartResult.ts` 의 조립 규칙과 같다.
    expect(instanceStartVerdict({ status: 'started', market_note: NOTE }).text).toBe(
      `인스턴스를 시작했습니다. ${NOTE}`,
    );
  });
});

describe('instanceStartVerdict — 켜지긴 했는데 «증권사가 키를 거절했다» (2026-10-04)', () => {
  // 백엔드 `instance_manager.broker_auth_start_note` 가 만드는 한 줄. 여기서 짓지 않는다.
  const AUTH = '증권사 인증 확인에 실패했습니다 — 켜 두어도 주문이 거절될 수 있습니다. API 키·시크릿·계좌번호와 증권사 IP 허용 설정을 확인해 주세요. (증권사가 알려 온 사유: 모의투자 미신청 계좌입니다)'

  it('★핵심★ 켠 것은 사실이라 running 은 유지하되 «말없이» 넘어가지 않는다', () => {
    const v = instanceStartVerdict({ status: 'started', auth_note: AUTH });
    expect(v.running).toBe(true);
    expect(v.ok).toBe(false);
  });

  it('제목이 「시작」에 머물지 않는다 — 알림 제목만 보고 닫아도 사실이 남는다', () => {
    const v = instanceStartVerdict({ status: 'started', auth_note: AUTH });
    expect(v.title).not.toBe('시작');
    expect(v.title).toContain('거절');
  });

  it('★두 쪽지가 함께 와도 하나가 다른 하나를 지우지 않는다★ 인증 쪽지가 먼저다', () => {
    const v = instanceStartVerdict({
      status: 'started', auth_note: AUTH, market_note: '곧 끝납니다',
    });
    expect(v.text).toBe(`인스턴스를 시작했습니다. ${AUTH} 곧 끝납니다`);
    expect(v.title).toContain('거절');     // 손으로 고칠 일이 먼저다
  });

  it('구버전 백엔드·검증을 통한 회에는 한 글자도 안 붙는다(§178)', () => {
    for (const note of [null, undefined, '', '   ']) {
      const v = instanceStartVerdict({ status: 'started', auth_note: note });
      expect(v.ok).toBe(true);
      expect(v.title).toBe('시작');
      expect(v.text).toBe('인스턴스를 시작했습니다.');
    }
  });

  it('실패 갈래는 인증 쪽지가 와도 켜진 것이 아니다', () => {
    const v = instanceStartVerdict({ status: 'error', reason: 'x', auth_note: AUTH });
    expect(v.running).toBe(false);
    expect(v.ok).toBe(false);
  });

  it('PC 와 같은 문장이다 — 같은 계좌를 폰과 PC 가 다르게 말하지 않는다', () => {
    // 데스크톱 `alpha-desktop/src/lib/instanceStartResult.ts` 의 조립 규칙과 같다.
    expect(instanceStartVerdict({ status: 'started', auth_note: AUTH }).text).toBe(
      `인스턴스를 시작했습니다. ${AUTH}`,
    );
  });
});
