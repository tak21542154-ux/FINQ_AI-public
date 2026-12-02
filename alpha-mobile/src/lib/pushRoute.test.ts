import { describe, it, expect } from 'vitest';
import { pushTapTarget, isRoutablePushType } from './pushRoute';

describe('pushTapTarget', () => {
  it('운영자 답변 푸시는 고객 게시판으로 가면서 «그 글 번호» 를 같이 넘긴다', () => {
    expect(pushTapTarget({ type: 'support_reply', post_id: '12' })).toEqual({
      pathname: '/support',
      type: 'support_reply',
      params: { postId: '12' },
    });
  });

  it('글 번호를 못 읽으면 번호 없이 목록으로만 간다 — 엉뚱한 글을 열지 않는다', () => {
    for (const bad of [undefined, null, '', '  ', 'abc', '1.5', '-3', '0', '007x', {}, []]) {
      expect(pushTapTarget({ type: 'support_reply', post_id: bad })).toEqual({
        pathname: '/support',
        type: 'support_reply',
      });
    }
  });

  it('숫자로 실려 와도 읽고, 앞자리 0 은 다듬는다', () => {
    expect(pushTapTarget({ type: 'support_reply', post_id: 12 })?.params).toEqual({ postId: '12' });
    expect(pushTapTarget({ type: 'support_reply', post_id: '007' })?.params).toEqual({ postId: '7' });
  });

  it('자동 시작 실패 푸시는 어느 인스턴스인지와 몇 개였는지를 화면까지 넘긴다', () => {
    const t = pushTapTarget({ type: 'instance_auto_start_failed', instance_id: '7', count: '2' });
    expect(t?.params).toEqual({ instanceId: '7', failedCount: '2' });
  });

  it('개수를 모르면 개수만 지어내지 않는다 — 번호는 그대로 넘긴다', () => {
    for (const bad of [undefined, '', 'many', '0', -2]) {
      expect(
        pushTapTarget({ type: 'instance_auto_start_failed', instance_id: '7', count: bad })?.params,
      ).toEqual({ instanceId: '7' });
    }
  });

  it('번호를 못 읽으면 개수만 싣지 않는다 — 짚어 줄 카드가 없으면 목록과 같다', () => {
    // 서버는 id 가 없으면 빈 문자열을 싣는다(`instance_start_push.py:77`).
    for (const bad of [undefined, '', '  ', 'abc', '0', '-3']) {
      expect(
        pushTapTarget({ type: 'instance_auto_start_failed', instance_id: bad, count: '2' })?.params,
      ).toBeUndefined();
    }
  });

  it('자동 시작 실패 푸시는 인스턴스 목록으로 간다 — 사유가 그 카드에 붙어 있다', () => {
    expect(pushTapTarget({ type: 'instance_auto_start_failed', instance_id: '7', count: '2' })).toEqual({
      pathname: '/(tabs)/instances',
      type: 'instance_auto_start_failed',
      params: { instanceId: '7', failedCount: '2' },
    });
  });

  it('라이선스 만료 안내 푸시는 「내 라이선스」로 간다 — 등급·만료일·연장 자리가 거기다', () => {
    expect(pushTapTarget({ type: 'license_reminder' })).toEqual({
      pathname: '/my-license',
      type: 'license_reminder',
    });
    expect(isRoutablePushType('license_reminder')).toBe(true);
  });

  it('라이선스 푸시에는 파라미터를 지어내지 않는다 — 서버가 싣는 것은 type 하나다', () => {
    // 서버(`license_reminder.py:166`)가 싣는 값은 `{"type": "license_reminder"}` 뿐이다.
    // 딴 값이 섞여 와도 화면에 넘기지 않는다 — 그 화면은 제 라이선스를 스스로 불러 온다.
    for (const extra of [{ post_id: '9' }, { instance_id: '3' }, { days_left: '-2' }]) {
      expect(pushTapTarget({ type: 'license_reminder', ...extra })?.params).toBeUndefined();
    }
  });

  it('내용이 어디에 남는지 확인하지 못한 종류는 이동하지 않는다(§178)', () => {
    for (const type of ['morning_briefing', 'closing_report', 'anomaly_signal']) {
      expect(pushTapTarget({ type })).toBeNull();
      expect(isRoutablePushType(type)).toBe(false);
    }
  });

  it('무료체험·구독 안내 푸시를 누르면 내 라이선스가 열린다', () => {
    // 만료 예고(D-3·D-1)·만료·결제 확인이 한 종류(`trial_notification`)로 나간다
    // (`notification_service.py:296`). 셋 다 등급·만료일·남은 일수·연장 자리를
    // 말하는 글이고, 그것을 그리는 화면이 `app/my-license.tsx` 다.
    expect(pushTapTarget({ type: 'trial_notification' })).toEqual({
      pathname: '/my-license',
      type: 'trial_notification',
    });
    expect(isRoutablePushType('trial_notification')).toBe(true);
  });

  it('구독 안내 푸시에도 파라미터를 지어내지 않는다 — 서버가 싣는 것은 type 하나다', () => {
    for (const extra of [{ post_id: '9' }, { instance_id: '3' }, { days_left: '-2' }]) {
      expect(pushTapTarget({ type: 'trial_notification', ...extra })?.params).toBeUndefined();
    }
  });

  it('★되짚개★ 라이선스를 말하는 두 종류는 «같은 화면» 으로 간다', () => {
    // `license_reminder`(`license_reminder.py:166`)와 `trial_notification`
    // (`notification_service.py:296`)은 보내는 파일만 다를 뿐 고객에게는 같은 일이다
    // — 만료가 다가온다/지났다/갱신됐다. 한쪽만 옮기면 같은 사건이 두 화면으로
    // 갈리므로 여기서 못 박는다.
    expect(pushTapTarget({ type: 'trial_notification' })?.pathname)
      .toBe(pushTapTarget({ type: 'license_reminder' })?.pathname);
  });

  it('★되짚개★ 서버가 보내는데 아직 안 이은 종류는 «머리말에 이유가 적힌 것» 뿐이다', () => {
    // 2026-09-20 에 백엔드 `data={"type": …}` 를 전수로 다시 세어 얻은 **여덟** 종류다.
    // ★종전 목록의 `community_notify` 는 푸시가 아니었다★ `community.py:157` 은
    // `ws_manager.send_to_user` 로 보내는 웹소켓 글이고, 폰은 이미 전역 배너
    // (`src/ui/CommunityNotifyToast.tsx`)로 받아 `app/community-detail.tsx` 로 보낸다.
    // 이 표가 볼 일이 아니라 목록에서 뺐다.
    // 새 종류를 잇거든 이 목록에서 빼라 — 안 빼면 이 시험이 먼저 깨져 알려 준다.
    const SERVER_SENDS_BUT_NOT_ROUTED = [
      'morning_briefing', 'closing_report', 'anomaly_signal',
      'scheduled_strategy',
      // 운영자(`FCM_ADMIN_TOKENS`)에게만 간다 — 고객 화면이 볼 자리가 없다.
      'daily_report',
    ];
    for (const type of SERVER_SENDS_BUT_NOT_ROUTED) {
      expect(isRoutablePushType(type)).toBe(false);
    }
    // 이은 것 넷은 반대로 반드시 살아 있어야 한다.
    for (const type of [
      'support_reply', 'instance_auto_start_failed', 'license_reminder', 'trial_notification',
      'sniper_bot',
    ]) {
      expect(isRoutablePushType(type)).toBe(true);
    }
    // 웹소켓 글은 푸시 표에 들어오면 안 된다(들어오면 같은 일을 두 벌로 처리하게 된다).
    expect(isRoutablePushType('community_notify')).toBe(false);
  });

  it('종류가 없거나 비어 있으면 이동하지 않는다', () => {
    expect(pushTapTarget({})).toBeNull();
    expect(pushTapTarget({ type: '' })).toBeNull();
    expect(pushTapTarget({ type: '   ' })).toBeNull();
  });

  it('data 가 없거나 객체가 아니면 이동하지 않는다', () => {
    expect(pushTapTarget(null)).toBeNull();
    expect(pushTapTarget(undefined)).toBeNull();
    expect(pushTapTarget('support_reply')).toBeNull();
    expect(pushTapTarget(['support_reply'])).toBeNull();
    expect(pushTapTarget(7)).toBeNull();
  });

  it('type 이 문자열이 아니면 버린다 — FCM 은 문자열만 싣는다', () => {
    expect(pushTapTarget({ type: 1 })).toBeNull();
    expect(pushTapTarget({ type: { name: 'support_reply' } })).toBeNull();
  });

  it('앞뒤 공백은 다듬어 읽는다', () => {
    expect(pushTapTarget({ type: ' support_reply ' })?.pathname).toBe('/support');
  });

  it('모르는 종류는 이름을 지어내지 않고 그냥 null 이다', () => {
    expect(pushTapTarget({ type: 'whatever_new_type' })).toBeNull();
    expect(isRoutablePushType('whatever_new_type')).toBe(false);
  });

  it('Object.prototype 의 키를 종류로 오인하지 않는다', () => {
    expect(pushTapTarget({ type: 'constructor' })).toBeNull();
    expect(pushTapTarget({ type: 'toString' })).toBeNull();
    expect(isRoutablePushType('toString')).toBe(false);
  });

  describe('sniper_bot — 봇 알림을 누르면 «그 봇» 으로 간다', () => {
    it('번호를 실어 오면 SNIPER 화면으로 가고 그 번호를 넘긴다', () => {
      // 서버가 싣는 꼴 그대로다(`app/engine/wild_sniper.py:1000` — 문자열).
      const t = pushTapTarget({ type: 'sniper_bot', instance_id: '7' });
      expect(t).toEqual({ pathname: '/(tabs)/sniper', type: 'sniper_bot', params: { instanceId: '7' } });
    });

    it('★번호가 없으면 아무 데도 안 간다★ 그 화면은 «활성 계좌» 의 봇만 그린다', () => {
      // 번호 없이 보내면 알림과 «다른 봇» 이 열린다 — 지금보다 나쁘다.
      expect(pushTapTarget({ type: 'sniper_bot' })).toBeNull();
      expect(pushTapTarget({ type: 'sniper_bot', instance_id: '' })).toBeNull();
      expect(pushTapTarget({ type: 'sniper_bot', instance_id: 'abc' })).toBeNull();
      expect(pushTapTarget({ type: 'sniper_bot', instance_id: '0' })).toBeNull();
      expect(pushTapTarget({ type: 'sniper_bot', instance_id: '-3' })).toBeNull();
    });

    it('숫자로 실려 와도 읽고, 앞자리 0 은 다듬는다', () => {
      expect(pushTapTarget({ type: 'sniper_bot', instance_id: 7 })?.params)
        .toEqual({ instanceId: '7' });
      expect(pushTapTarget({ type: 'sniper_bot', instance_id: '007' })?.params)
        .toEqual({ instanceId: '7' });
    });

    it('★되짚개★ 번호를 넘기는 두 종류는 «같은 키 이름» 을 쓴다', () => {
      // 받는 화면 둘 다 `instanceDeepLinkId` 한 벌로 읽는다 — 키가 갈리면 한쪽만 는다.
      const a = pushTapTarget({ type: 'sniper_bot', instance_id: '7' })?.params;
      const b = pushTapTarget({ type: 'instance_auto_start_failed', instance_id: '7' })?.params;
      expect(Object.keys(a ?? {})).toEqual(['instanceId']);
      expect(b?.instanceId).toBe('7');
    });
  });
});
