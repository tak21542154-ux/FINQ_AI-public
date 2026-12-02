import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  ALERT_CHANNELS_RELOAD_LABEL,
  alertChannelsReadStateAfterLoad,
  canEditAlertChannels,
  alertChannelsUnknownNote,
  shouldOfferAlertChannelsReload,
  alertChannelsReloadLabel,
} from './alertChannelsState';

describe('alertChannelsReadStateAfterLoad', () => {
  it('성공하면 known', () => {
    expect(alertChannelsReadStateAfterLoad({ hasChannels: true, error: null })).toBe('known');
    expect(alertChannelsReadStateAfterLoad({ hasChannels: true, error: undefined })).toBe('known');
  });

  it('★첫 조회가 넘어지면 failed★ 손에 값이 0건이라 보이는 것은 지어낸 것이다', () => {
    expect(alertChannelsReadStateAfterLoad({ hasChannels: false, error: new Error('x') })).toBe(
      'failed',
    );
  });

  it('★플래그보다 데이터가 우선★ 되읽기가 넘어져도 받아 둔 값이 있으면 known 으로 남는다', () => {
    // 이 화면은 포커스마다 다시 읽는다. 한 번 넘어졌다고 잠그면 webhook 을 못 고친다.
    expect(alertChannelsReadStateAfterLoad({ hasChannels: true, error: new Error('x') })).toBe(
      'known',
    );
  });
});

describe('canEditAlertChannels', () => {
  it('서버가 준 값을 그리고 있을 때만 쓸 수 있다', () => {
    expect(canEditAlertChannels('known')).toBe(true);
  });

  it('★못 읽은 회에는 막는다★ 빈 칸으로 보낸 한 번이 등록된 webhook 을 지운다', () => {
    expect(canEditAlertChannels('failed')).toBe(false);
  });

  it('아직 묻는 중에도 막는다 — 답이 오기 전 값은 내 설정이 아니다', () => {
    expect(canEditAlertChannels('loading')).toBe(false);
  });
});

describe('alertChannelsUnknownNote', () => {
  it('평소에는 한 줄도 늘지 않는다', () => {
    expect(alertChannelsUnknownNote('known')).toBeNull();
    expect(alertChannelsUnknownNote('loading')).toBeNull();
  });

  it('★보이는 것이 내 설정이 아니라는 것을 먼저 말한다★', () => {
    const note = alertChannelsUnknownNote('failed');
    expect(note).toContain('서버에서 읽어 온 값이 아닙니다');
    // 「미등록으로 보일 수 있다」 를 말해야 고객이 [해제] 를 안 누른다.
    expect(note).toContain('미등록');
    // 막아 둔 사실과 푸는 법을 같은 줄에서 말한다.
    expect(note).toContain('막아 두었습니다');
    expect(note).toContain(ALERT_CHANNELS_RELOAD_LABEL);
  });

  it('사유를 받으면 그대로 덧붙인다', () => {
    expect(alertChannelsUnknownNote('failed', new Error('네트워크 연결 실패'))).toContain(
      '(사유: 네트워크 연결 실패)',
    );
  });

  it('★지어내지 않는다(§178)★ 사유가 없으면 사유 괄호를 붙이지 않는다', () => {
    expect(alertChannelsUnknownNote('failed')).not.toContain('사유:');
    // 빈 문자열만 던져진 회도 마찬가지 — `apiErrorText(err, '')` 가 빈 말을 준다.
    expect(alertChannelsUnknownNote('failed', new Error(''))).not.toContain('사유:');
  });
});

describe('shouldOfferAlertChannelsReload / alertChannelsReloadLabel', () => {
  it('못 읽은 회에만 버튼을 내놓는다', () => {
    expect(shouldOfferAlertChannelsReload('failed')).toBe(true);
    expect(shouldOfferAlertChannelsReload('known')).toBe(false);
    expect(shouldOfferAlertChannelsReload('loading')).toBe(false);
  });

  it('다시 읽는 동안에는 그 사실을 버튼 글자로 말한다', () => {
    expect(alertChannelsReloadLabel(false)).toBe(ALERT_CHANNELS_RELOAD_LABEL);
    expect(alertChannelsReloadLabel(true)).toBe('다시 읽는 중…');
  });
});

// ── 화면이 실제로 그 규칙을 쓰는지(배선) ─────────────────────────────
// 순수 함수만 재고 배선을 안 재면, 화면이 이 함수를 안 부르는 날 시험은 조용히
// 통과한다. 이 파일이 잡은 결함이 바로 «화면이 막지 않는 것» 이었다.
const SCREEN = fs.readFileSync(path.join(__dirname, '../../app/alert-channels.tsx'), 'utf8');

describe('app/alert-channels.tsx 배선', () => {
  it('판정을 화면에서 한 번만 풀어 쓴다', () => {
    expect(SCREEN).toContain('const canEdit = canEditAlertChannels(readState);');
  });

  it('★등록을 지우던 두 버튼이 판정에 걸려 있다★ 디스코드·슬랙 [등록/해제]', () => {
    const guarded = SCREEN.match(/disabled=\{saving \|\| !canEdit\}/g) ?? [];
    expect(guarded.length).toBe(2);
  });

  it('스위치 셋도 전부 걸려 있다 — 껐다 켜는 것도 서버에 쓰는 일이다', () => {
    const guarded = SCREEN.match(/disabled=\{saving \|\| !canEdit \|\| !channels\?\./g) ?? [];
    expect(guarded.length).toBe(3);
  });

  it('테스트 발송도 막는다 — 활성 채널을 모르는 회에 쏘면 결과를 읽을 수 없다', () => {
    expect(SCREEN).toContain('disabled={testing || !canEdit}');
  });

  it('★화면만 잠그면 저장이 샌다★ 쓰는 네 곳에서 한 번 더 막는다', () => {
    const guards = SCREEN.match(/if \(!canEdit\) return;/g) ?? [];
    expect(guards.length).toBe(4);
  });

  it('조회 실패를 알림창 하나로 삼키지 않는다 — 사유가 화면에 남는다', () => {
    expect(SCREEN).not.toContain("Alert.alert('불러오기 실패'");
    expect(SCREEN).toContain('alertChannelsUnknownNote(readState, readErr)');
  });

  it('그 자리에서 다시 읽는 길이 있다', () => {
    expect(SCREEN).toContain('shouldOfferAlertChannelsReload(readState)');
    expect(SCREEN).toContain('alertChannelsReloadLabel(reloading)');
  });

  it('★모든 쓰기 응답이 ref 를 같이 갱신한다★ 안 하면 되읽기 판정이 낡은 값을 본다', () => {
    // `setChannels(` 를 직접 부르는 자리는 `putChannels` 안 한 곳뿐이어야 한다.
    const direct = SCREEN.match(/setChannels\(/g) ?? [];
    expect(direct.length).toBe(1);
    expect(SCREEN).toContain('channelsRef.current = next;');
  });

  it('★텔레그램 연동으로 가는 길은 못 읽은 회에도 남는다★ 막는 것은 쓰는 쪽뿐이다', () => {
    // 카드를 빈 상태로 갈아치우면 그 길이 사라진다 — 그러지 않았음을 잰다.
    expect(SCREEN).toContain('router.push(telegramHint.action!.route as any)');
  });
});

// ★백엔드가 빈 칸을 «지움» 으로 받는다는 사실을 베껴 적지 않고 «잰다»★
// 이 잠금의 근거가 그 한 줄이다. 백엔드가 빈 문자열을 무시하도록 바뀌는 날
// 이 시험이 먼저 빨강이 되어, 다음 회차가 잠금을 다시 따져 보게 한다.
const BACKEND = path.join(__dirname, '../../../alpha-backend/app/api/routes/alert_channels.py');

describe('PUT /api/user/alert-channels 는 빈 webhook 을 «지움» 으로 받는다', () => {
  it.skipIf(!fs.existsSync(BACKEND))('빈 문자열이 None 으로 적힌다', () => {
    const py = fs.readFileSync(BACKEND, 'utf8');
    expect(py).toContain('url = body.discord_webhook_url.strip() or None');
    expect(py).toContain('current_user.discord_webhook_url = url');
    expect(py).toContain('url = body.slack_webhook_url.strip() or None');
    expect(py).toContain('current_user.slack_webhook_url = url');
  });
});
