import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  pushEnableAlert,
  pushEnableButtonValue,
  pushDeviceStatusText,
  PUSH_ENABLE_LABEL,
  PUSH_ENABLE_TARGET,
  PUSH_RESET_LABEL,
  pushResetConfirm,
  pushResetDone,
  type PushEnableResult,
} from './pushEnableState';

const fail = (reason: PushEnableResult['reason'], detail?: string): PushEnableResult => ({
  ok: false, reason, detail,
});

describe('pushEnableAlert', () => {
  it('성공했을 때만 알림이 온다고 말한다', () => {
    const m = pushEnableAlert({ ok: true, reason: 'ok' });
    expect(m.title).toBe('알림을 켰습니다');
    expect(m.body).toContain('알림이 옵니다');
  });

  it('실패는 성공처럼 적지 않는다 — 어떤 사유에도 "알림이 옵니다" 가 없다', () => {
    const reasons: PushEnableResult['reason'][] = [
      'unsupported', 'simulator', 'permission_denied', 'token_failed', 'server_failed',
    ];
    for (const r of reasons) {
      const m = pushEnableAlert(fail(r));
      expect(m.title).toBe('알림을 켜지 못했습니다');
      expect(m.body).not.toContain('알림이 옵니다');
    }
  });

  it('권한 거부는 고객이 다음에 할 일(설정에서 허용)을 알려 준다', () => {
    expect(pushEnableAlert(fail('permission_denied')).body).toContain('설정');
  });

  it('원인 문자열이 있으면 그대로 싣는다', () => {
    expect(pushEnableAlert(fail('server_failed', '토큰이 유효하지 않습니다')).body)
      .toContain('토큰이 유효하지 않습니다');
  });

  it('원인이 없으면 지어내지 않는다', () => {
    expect(pushEnableAlert(fail('token_failed')).body).not.toContain('원인:');
    expect(pushEnableAlert(fail('token_failed', '   ')).body).not.toContain('원인:');
  });
});

describe('pushEnableButtonValue', () => {
  it('요청 중에는 진행 중임을 적고, 평소엔 아무것도 안 적는다', () => {
    expect(pushEnableButtonValue(true)).toBe('등록 중…');
    expect(pushEnableButtonValue(false)).toBeUndefined();
  });
});

describe('pushDeviceStatusText', () => {
  it('서버가 센 단말이 있으면 개수와 플랫폼을 적는다', () => {
    const t = pushDeviceStatusText({ tokens: 2, platforms: ['android', 'ios'] });
    expect(t).toContain('2개 단말 등록됨');
    expect(t).toContain('android, ios');
  });

  it('플랫폼을 모르면 개수만 적는다(빈 값으로 꼬리를 만들지 않는다)', () => {
    expect(pushDeviceStatusText({ tokens: 1, platforms: ['', '  '] })).toBe('✓ 1개 단말 등록됨');
    expect(pushDeviceStatusText({ tokens: 1 })).toBe('✓ 1개 단말 등록됨');
  });

  it('아직 누른 적 없고 단말도 없으면 "자동 등록" 을 기다리라고 하지 않는다', () => {
    const t = pushDeviceStatusText({ tokens: 0, last: null });
    expect(t).toContain('등록되어 있지 않습니다');
    expect(t).toContain('이 기기에서 알림 받기');
    expect(t).not.toContain('자동');
  });

  it('실패한 적이 있으면 사유를 그 자리에 남긴다', () => {
    expect(pushDeviceStatusText({ tokens: 0, last: fail('permission_denied') }))
      .toContain('알림 권한이 꺼져 있습니다');
    expect(pushDeviceStatusText({ tokens: 0, last: fail('simulator') }))
      .toContain('시뮬레이터');
  });

  it('서버는 받았는데 목록에 안 보이면 둘 다 사실대로 적는다', () => {
    const t = pushDeviceStatusText({ tokens: 0, last: { ok: true, reason: 'ok' } });
    expect(t).toContain('받았습니다');
    expect(t).toContain('아직 보이지 않습니다');
  });

  it('서버 목록이 우선이다 — 실패한 적이 있어도 등록된 단말이 있으면 그것을 적는다', () => {
    expect(pushDeviceStatusText({ tokens: 1, platforms: ['android'], last: fail('server_failed') }))
      .toContain('1개 단말 등록됨');
  });

  it('이상한 개수는 0으로 본다 — 음수·NaN 을 그대로 화면에 내지 않는다', () => {
    expect(pushDeviceStatusText({ tokens: -3, last: null })).toContain('등록되어 있지 않습니다');
    expect(pushDeviceStatusText({ tokens: Number.NaN, last: null })).toContain('등록되어 있지 않습니다');
  });
});

// ── 못 물어본 회를 「없다」 고 말하지 않는다(§178) ────────────────────
describe('pushDeviceStatusText — 목록 조회가 실패한 회', () => {
  it('★「등록되어 있지 않습니다」 라고 단정하지 않는다★ 모른다고 말한다', () => {
    const t = pushDeviceStatusText({ tokens: 0, last: null, state: 'failed' });
    expect(t).toContain('읽지 못했습니다');
    expect(t).toContain('알 수 없습니다');
    expect(t).not.toContain('등록되어 있지 않습니다');
    // 물어보지도 못한 회에 「눌러 주세요」 로 몰지 않는다.
    expect(t).not.toContain('이 기기에서 알림 받기」를 눌러 주세요');
  });

  it('사유가 있으면 그대로 붙이고, 없으면 빈 괄호를 남기지 않는다', () => {
    expect(pushDeviceStatusText({ tokens: 0, state: 'failed', err: new Error('API Error: 500 — 서버 오류') }))
      .toContain('(사유: 서버 오류)');
    expect(pushDeviceStatusText({ tokens: 0, state: 'failed' })).not.toContain('사유:');
  });

  it('고객 화면에 API 경로·상태코드 접두사를 그대로 싣지 않는다', () => {
    const t = pushDeviceStatusText({ tokens: 0, state: 'failed', err: new Error('API Error: 500 — 서버 오류') });
    expect(t).not.toContain('API Error');
    expect(t).not.toContain('/api/');
  });

  it('방금 누른 등록이 성공했어도 «목록에 안 보인다» 고 말하지 않는다 — 못 읽었을 뿐이다', () => {
    const t = pushDeviceStatusText({ tokens: 0, last: { ok: true, reason: 'ok' }, state: 'failed' });
    expect(t).toContain('서버가 받았습니다');
    expect(t).not.toContain('아직 보이지 않습니다');
  });

  it('방금 누른 등록이 실패했으면 그 사유도 함께 적는다', () => {
    expect(pushDeviceStatusText({ tokens: 0, last: fail('permission_denied'), state: 'failed' }))
      .toContain('알림 권한이 꺼져 있습니다');
  });

  it('앞서 읽어 둔 목록이 있으면 버리지 않되 «언제 읽은 값인지» 를 적는다', () => {
    const t = pushDeviceStatusText({ tokens: 2, platforms: ['android'], state: 'failed' });
    expect(t).toContain('2개 단말 등록됨');
    expect(t).toContain('마지막으로 읽었을 때의 것');
  });

  it("읽은 회(`known`)·안 준 회는 종전과 한 글자도 다르지 않다", () => {
    expect(pushDeviceStatusText({ tokens: 0, last: null, state: 'known' }))
      .toBe(pushDeviceStatusText({ tokens: 0, last: null }));
    expect(pushDeviceStatusText({ tokens: 1, platforms: ['ios'], state: 'known' }))
      .toBe('✓ 1개 단말 등록됨 — ios');
  });
});

// ── 화면이 실제로 그 판정을 넘기는지(범위) ───────────────────────────
// 순수 함수만 재고 배선을 안 재면, 화면이 `state` 를 안 넘기는 날 시험은 조용히
// 통과한다 — 이 조각이 잡은 결함이 바로 «화면이 실패를 안 넘기는 것» 이었다.
const SETTINGS = fs.readFileSync(path.join(__dirname, '../../app/settings.tsx'), 'utf8');

describe('app/settings.tsx 배선 — 단말 목록 조회', () => {
  it('카테고리와 토큰을 한 `Promise.all` 로 묶지 않는다 — 하나가 넘어져도 나머지는 산다', () => {
    expect(SETTINGS).toContain('await Promise.allSettled([');
    expect(SETTINGS).not.toContain('const [prefs, tokens] = await Promise.all([');
  });

  it('조회 실패를 삼키지 않는다', () => {
    expect(SETTINGS).toContain("setPushTokensState('failed')");
    expect(SETTINGS).toContain("setPushTokensState('known')");
  });

  it('상태 문구에 판정과 사유를 실제로 넘긴다', () => {
    expect(SETTINGS).toContain('state: pushTokensState');
    expect(SETTINGS).toContain('err: pushTokensErr');
  });

  it('「이 기기에서 알림 받기」 뒤의 되읽기 실패도 빈 `catch` 로 버리지 않는다', () => {
    expect(SETTINGS).not.toContain('// 목록을 다시 읽지 못했다 — 상태 문구가 그것을 그대로 말한다.');
  });
});

// ── 가리킨 자리가 실제로 그 자리인가(조각 ᵈʳᵛ-o¹ᵇ¹³) ─────────────────
// ★이름 글자만 베끼는 시험은 이 부류를 못 잡는다★ 종전 시험은
// `expect(t).toContain('이 기기에서 알림 받기')` 뿐이라, 문구가 「아래」라고
// **틀린 자리**를 가리키는 동안에도 조용히 통과했다. 그리는 소스를 읽어 잰다.
describe('app/settings.tsx 배선 — 안내가 가리킨 버튼의 이름과 자리', () => {
  it('가리킨 글자는 화면이 실제로 그리는 그 라벨이다(사본 0곳)', () => {
    // 화면은 손수 글자를 적지 않고 이 한 벌을 쓴다.
    expect(SETTINGS).toContain('label={PUSH_ENABLE_LABEL}');
    expect(SETTINGS).not.toContain(`label="${PUSH_ENABLE_LABEL}"`);
    expect(pushDeviceStatusText({ tokens: 0, last: null })).toContain(PUSH_ENABLE_LABEL);
  });

  it('★이 조각의 핵심★ 그 버튼은 안내문보다 «위» 에 선다 — 「아래」라고 하지 않는다', () => {
    const btn = SETTINGS.indexOf('label={PUSH_ENABLE_LABEL}');
    const note = SETTINGS.indexOf('{pushDeviceStatusText({');
    expect(btn).toBeGreaterThan(-1);
    expect(note).toBeGreaterThan(-1);
    // 렌더 순서: 버튼이 먼저, 안내문이 그 다음. 그러므로 버튼은 안내문의 위다.
    expect(btn).toBeLessThan(note);

    const t = pushDeviceStatusText({ tokens: 0, last: null });
    expect(t).toContain(PUSH_ENABLE_TARGET);
    expect(PUSH_ENABLE_TARGET.startsWith('위 ')).toBe(true);
    expect(t).not.toContain('아래');
  });

  it('아래로 훑어도 그 버튼은 없다 — [알림 설정 다시 읽기]는 조건부이고 이름도 다르다', () => {
    const note = SETTINGS.indexOf('{pushDeviceStatusText({');
    const below = SETTINGS.slice(note);
    // 안내문 아래쪽에 이 버튼을 다시 그리는 자리가 없다(있었다면 「아래」도 참일 수 있다).
    expect(below).not.toContain('label={PUSH_ENABLE_LABEL}');
    // 아래에 서는 그 버튼은 조건부다 — 없을 수도 있는 자리로 고객을 보내지 않는다.
    expect(SETTINGS).toContain('shouldOfferPushReload(pushPrefsState, pushTokensState)');
  });
});


// ── 「이 폰의 알림 등록 기록 지우기」 — 오지 않을 일을 기다리라고 하지 않는다 ────────
describe('pushResetConfirm / pushResetDone', () => {
  it('확인창도 결과창도 «재시작하면 등록된다» 고 말하지 않는다', () => {
    const bodies = [
      pushResetConfirm().body,
      pushResetDone(0).body,
      pushResetDone(3).body,
    ];
    for (const b of bodies) {
      // 종전 문구 그대로가 살아 있으면 안 된다(자동 등록은 꺼져 있다).
      expect(b).not.toContain('자동 재등록');
      expect(b).not.toContain('재시작 후 단말 재등록');
      // 되는 길을 반드시 가리킨다 — 말은 `PUSH_ENABLE_TARGET` 한 벌이다.
      expect(b).toContain(PUSH_ENABLE_TARGET);
      expect(b).toContain('자동으로 되지 않습니다');
    }
  });

  it('서버 단말을 지운다고 말하지 않는다 — 지우는 것은 이 폰의 기록뿐이다', () => {
    expect(pushResetConfirm().body).toContain('서버에 등록된 단말은 지워지지 않습니다');
    expect(pushResetDone(0).body).toContain('서버에 등록된 단말은 그대로입니다');
    expect(pushResetDone(2).body).toContain('서버에 등록된 단말은 그대로입니다');
  });

  it('0건을 «했다» 로 적지 않는다(§178)', () => {
    const zero = pushResetDone(0);
    expect(zero.title).toBe('지울 것이 없었습니다');
    expect(zero.body).toContain('지울 알림 등록 기록이 없었습니다');
    expect(zero.body).not.toContain('0건을 지웠습니다');
    // 내부 용어(「푸시 키」)를 고객에게 보이지 않는다.
    expect(zero.body).not.toContain('푸시 키');
  });

  it('실제로 지운 회는 그 수를 적는다', () => {
    const some = pushResetDone(3);
    expect(some.title).toBe('지웠습니다');
    expect(some.body).toContain('3건을 지웠습니다');
  });

  it('이상한 수를 지어내지 않는다', () => {
    expect(pushResetDone(-5).title).toBe('지울 것이 없었습니다');
    expect(pushResetDone(Number.NaN).title).toBe('지울 것이 없었습니다');
    expect(pushResetDone(2.7).body).toContain('2건을 지웠습니다');
  });

  it('이름이 «재등록» 이 아니다 — 이 단추는 등록을 하지 않는다', () => {
    expect(PUSH_RESET_LABEL).not.toContain('재등록');
    expect(PUSH_RESET_LABEL).not.toBe(PUSH_ENABLE_LABEL);
  });
});

describe('설정 화면 배선 — 그 단추가 이 한 벌을 쓴다', () => {
  it('화면이 종전 거짓 문구를 한 글자도 안 들고 있다', () => {
    expect(SETTINGS).not.toContain('앱 재시작 시 자동 재등록됩니다');
    expect(SETTINGS).not.toContain('앱 재시작 후 단말 재등록됩니다');
    expect(SETTINGS).not.toContain('개 푸시 키 초기화');
    expect(SETTINGS).not.toContain("label=\"푸시 단말 재등록\"");
  });

  it('단추 이름과 두 창이 모두 이 한 벌에서 온다', () => {
    expect(SETTINGS).toContain('label={PUSH_RESET_LABEL}');
    expect(SETTINGS).toContain('pushResetConfirm()');
    expect(SETTINGS).toContain('pushResetDone(toDelete.length)');
  });

  it('지우는 대상은 그대로다 — 이 조각은 문구만 고쳤다', () => {
    expect(SETTINGS).toContain("k.startsWith('alpha_push_')");
  });
});
