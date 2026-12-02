/**
 * 사용 기록을 남길 때 **고객의 것이 서버로 새어 나가지 않는지** 못질한다.
 *
 * 대기 항목이 선을 그어 두었다 — 「개인정보 최소화. 종목명·금액 같은 것을
 * 이벤트에 담지 마라 — 화면 이름과 동작 종류면 충분하다」.
 * 이 앱의 라우트에는 실제로 고객의 것이 섞인다:
 *     /community-detail?id=8821        그 사람이 읽은 글
 *     /order?code=005930&side=buy      그 사람이 사려던 종목·방향
 * 우리가 알고 싶은 것은 「주문 화면에 왔다」뿐이다.
 */
import { describe, it, expect } from 'vitest';
import {
  trackScreenName,
  trackPath,
  TRACKED_SCREENS,
  OTHER_SCREEN,
  isTrackEvent,
  TRACK_EVENTS,
} from './appTrackPath';

describe('★고객의 것을 서버로 보내지 않는다★', () => {
  it('쿼리는 통째로 버린다 — 종목코드·방향', () => {
    expect(trackScreenName('/order?code=005930&side=buy')).toBe('order');
    expect(trackPath('/order?code=005930&side=buy')).toBe('/app/order');
  });

  it('글 번호도 남기지 않는다', () => {
    expect(trackScreenName('/community-detail?id=8821')).toBe('community-detail');
    expect(trackScreenName('/marketplace-detail?id=42')).toBe('marketplace-detail');
  });

  it('경로 안의 숫자 조각도 버린다', () => {
    expect(trackScreenName('/community/8821')).toBe('community');
    expect(trackScreenName('/order/005930')).toBe('order');
  });

  it('해시도 버린다', () => {
    expect(trackScreenName('/my-license#plans')).toBe('my-license');
  });

  it('★결과에 숫자가 절대 남지 않는다★ — 한 줄로 못 박는다', () => {
    const dirty = [
      '/order?code=005930&side=buy&qty=10&price=70000',
      '/community-detail?id=8821&from=push',
      '/community/8821/comment/77',
      '/marketplace-detail?id=42',
    ];
    for (const d of dirty) {
      expect(trackPath(d), d).not.toMatch(/\d/);
    }
  });
});

describe('화면 이름은 «미리 정한 목록» 으로만 남는다', () => {
  it('탭 경로의 괄호를 벗긴다', () => {
    expect(trackScreenName('/(tabs)/index')).toBe('tabs/index');
    expect(trackScreenName('/(tabs)/scheduled')).toBe('tabs/scheduled');
  });

  it('목록에 있는 화면은 그대로 남는다', () => {
    for (const s of ['login', 'my-license', 'instance-add', 'settings']) {
      expect(trackScreenName(`/${s}`)).toBe(s);
    }
  });

  it('★목록에 없으면 other★ 새 화면이 생겨도 흘려보내지 않는다', () => {
    expect(trackScreenName('/secret-internal-debug')).toBe(OTHER_SCREEN);
    expect(trackScreenName('/admin/whatever')).toBe(OTHER_SCREEN);
  });

  it('목록 자체에 값처럼 보이는 것이 없다', () => {
    for (const s of TRACKED_SCREENS) {
      expect(s, s).not.toMatch(/[\d?=&#]/);
    }
  });

  it('목록에 중복이 없다', () => {
    expect(new Set(TRACKED_SCREENS).size).toBe(TRACKED_SCREENS.length);
  });
});

describe('§178 — ★모르면 «other» 라고 말한다★', () => {
  it('빈 값·null·undefined 는 other', () => {
    expect(trackScreenName('')).toBe(OTHER_SCREEN);
    expect(trackScreenName(null)).toBe(OTHER_SCREEN);
    expect(trackScreenName(undefined)).toBe(OTHER_SCREEN);
    expect(trackScreenName('   ')).toBe(OTHER_SCREEN);
  });

  it('슬래시뿐이어도 other', () => {
    expect(trackScreenName('/')).toBe(OTHER_SCREEN);
    expect(trackScreenName('///')).toBe(OTHER_SCREEN);
  });

  it('숫자뿐인 경로도 other — 지어내지 않는다', () => {
    expect(trackScreenName('/8821')).toBe(OTHER_SCREEN);
  });
});

describe('보낼 이벤트는 서버가 아는 것뿐이다', () => {
  it('백엔드 VALID_EVENTS 와 같은 이름을 쓴다', () => {
    // 백엔드: {"pageview", "signup_start", "app_open", "custom"}
    // `custom` 은 «서버가 모르는 것을 접는» 자리라 우리가 먼저 보내지 않는다.
    expect([...TRACK_EVENTS].sort()).toEqual(['app_open', 'pageview', 'signup_start']);
    expect(TRACK_EVENTS as readonly string[]).not.toContain('custom');
  });

  it('모르는 이벤트는 거른다', () => {
    expect(isTrackEvent('pageview')).toBe(true);
    expect(isTrackEvent('app_open')).toBe(true);
    expect(isTrackEvent('order_placed')).toBe(false);
    expect(isTrackEvent('custom')).toBe(false);
  });
});

describe('홈페이지 방문과 섞이지 않는다', () => {
  it('앱에서 온 것은 /app/ 로 시작한다', () => {
    expect(trackPath('/(tabs)/index')).toBe('/app/tabs/index');
    expect(trackPath('/login')).toBe('/app/login');
  });
});

describe('이 시험이 실제로 무엇을 잡는지(변이 확인)', () => {
  it('라우트를 그대로 보냈다면 종목코드가 새어 나간다', () => {
    const raw = '/order?code=005930&side=buy';
    expect(raw).toContain('005930');          // ← 종전 방식이면 이대로 나간다
    expect(trackPath(raw)).not.toContain('005930');
  });

  it('«숫자만 지우는» 방식이었다면 파라미터 «이름» 이 남는다', () => {
    const naive = '/order?code=&side=buy';    // 숫자만 지운 꼴
    expect(naive).toContain('side=buy');
    expect(trackPath('/order?code=005930&side=buy')).toBe('/app/order');
  });
});
