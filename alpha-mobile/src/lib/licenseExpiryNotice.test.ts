/**
 * 「내 라이선스」 하단 고지가 **보내지 않는 알림을 약속하지 않는지** 못질한다.
 *
 * 2026-09-16 실측 — 그 자리에 「만료 D-7 / D-3 / D-1 / D-0 / D+3 시점에 자동 알림
 * 발송됩니다」가 박혀 있었는데, 다섯 중 둘은 보내지 않는다:
 *   · 보내는 곳은 `trial_expiry_scheduler.py` 하나이고 갈래는 D-3 · D-1 · 만료 셋.
 *   · D-7 은 `lifecycle_engine` 이 CRM 「할 일」을 적는 것이지 발송이 아니다.
 *   · D+3 은 발송 코드가 전 저장소에 0건이다.
 *
 * 짝이 되는 백엔드 시험: `alpha-backend/tests/test_expiry_notice_days.py`
 * (거기서 «실제 발송 시점» 을 세고, 여기서 «화면이 말하는 시점» 을 센다.
 *  한쪽만 바뀌면 둘 중 하나가 깨진다.)
 */
import { describe, it, expect } from 'vitest';
import {
  expiryNoticeText,
  EXPIRY_NOTICE_POINTS,
  EXPIRY_NOTICE_CHANNELS,
  EXPIRY_PUSH_TOGGLE_PATH,
} from './licenseExpiryNotice';

describe('★보내지 않는 것을 약속하지 않는다★', () => {
  it('D-7 을 말하지 않는다 — 그날 나가는 발송이 없다', () => {
    expect(expiryNoticeText()).not.toContain('D-7');
    expect(EXPIRY_NOTICE_POINTS).not.toContain('D-7');
  });

  it('D+3 을 말하지 않는다 — 발송 코드가 0건이다', () => {
    expect(expiryNoticeText()).not.toContain('D+3');
    expect(EXPIRY_NOTICE_POINTS.some((p) => p.includes('+'))).toBe(false);
  });

  it('만료 «이후» 를 약속하는 말이 없다', () => {
    const t = expiryNoticeText();
    expect(t).not.toMatch(/만료 후|만료 뒤|D\+\d/);
  });
});

describe('실제로 보내는 셋은 빠짐없이 말한다', () => {
  it('시점이 정확히 셋이다', () => {
    expect([...EXPIRY_NOTICE_POINTS]).toEqual(['D-3', 'D-1', '만료 당일']);
  });

  it('셋 다 문구에 들어 있다', () => {
    const t = expiryNoticeText();
    for (const p of EXPIRY_NOTICE_POINTS) expect(t).toContain(p);
  });
});

describe('★받을 수 없는 사람에게 «간다» 고 하지 않는다★', () => {
  it('메일로 간다는 것과 주소가 있어야 한다는 것을 말한다', () => {
    const t = expiryNoticeText();
    expect(t).toContain('메일');
    expect(t).toContain('등록');
  });

  it('「반드시」 같은 단정을 쓰지 않는다', () => {
    expect(expiryNoticeText()).not.toMatch(/반드시|무조건|항상/);
  });
});

/**
 * ★2026-10-02 — «채널» 을 못질한다★
 * 백엔드 두 발송 함수(`send_expiry_warning`·`send_expiry_notification`)가
 * `_save_expiry_inbox` · `_fcm_push` · 메일 **셋을 다** 한다. 종전 이 줄은
 * 메일 하나만 말해서, 메일함만 보던 고객이 앱에 이미 와 있는 안내를 놓쳤다.
 */
describe('★실제로 닿는 채널 셋을 빠짐없이 말한다★', () => {
  it('채널이 정확히 셋이다 — 앱 「알림」 · 푸시 · 메일', () => {
    expect([...EXPIRY_NOTICE_CHANNELS]).toEqual(['앱 「알림」', '푸시', '메일']);
  });

  it('셋 다 문구에 들어 있다', () => {
    const t = expiryNoticeText();
    for (const c of EXPIRY_NOTICE_CHANNELS) expect(t).toContain(c);
  });

  it('메일 하나만 말하지 않는다 — 앱 안으로도 온다는 것을 반드시 적는다', () => {
    expect(expiryNoticeText()).toContain('앱 「알림」');
  });
});

/**
 * ★같은 날 — «엉뚱한 설정 자리로 보내지 않는다»★
 * 「외부 알림 채널」(텔레그램·디스코드·슬랙)은 만료 안내 경로에 **0건**이다.
 * 거기서 무엇을 켜도 만료 안내는 오지 않는다. 정작 끄면 푸시가 안 오는 자리는
 * [설정 → 알림 설정] 의 「시스템 알림」(`_push_category_enabled` + `CATEGORY_SYSTEM`)다.
 *
 * ★종전 시험이 틀린 값을 «바꾸지 않은 것» 이라며 고정하고 있었다★
 * (`expect(expiryNoticeText()).toContain('외부 알림 채널')`) — 그 자리를 뒤집는다.
 */
describe('★힘이 없는 설정 자리로 보내지 않는다★', () => {
  it('「외부 알림 채널」 로 보내지 않는다 — 그 섹션은 이 안내에 아무 힘이 없다', () => {
    expect(expiryNoticeText()).not.toContain('외부 알림 채널');
  });

  it('텔레그램·디스코드·슬랙을 약속하지 않는다 — 발송 코드가 0건이다', () => {
    expect(expiryNoticeText()).not.toMatch(/텔레그램|디스코드|슬랙/);
  });

  it('정작 끄면 푸시가 안 오는 그 토글을 말한다', () => {
    expect(expiryNoticeText()).toContain(EXPIRY_PUSH_TOGGLE_PATH);
    expect(EXPIRY_PUSH_TOGGLE_PATH).toContain('시스템 알림');
    expect(EXPIRY_PUSH_TOGGLE_PATH).toContain('알림 설정');
  });
});

describe('바꾸지 «않은» 것', () => {
  it('여전히 ※ 로 시작하는 참고 문장이다', () => {
    expect(expiryNoticeText().startsWith('※')).toBe(true);
  });

  it('메일 주소 조건은 그대로다 — 「모름」·「닿는다」 인 회의 글자는 0글자 바뀜', () => {
    expect(expiryNoticeText()).toContain('메일 주소가 등록되어 있어야');
    expect(expiryNoticeText(true)).toContain('메일 주소가 등록되어 있어야');
    expect(expiryNoticeText(undefined)).toBe(expiryNoticeText());
  });
});

/**
 * ★메일이 닿을 수 없는 회원 — 종전엔 「나는 받는다」 로 읽혔다★ (2026-10-03 · ㉢)
 *
 * 가입 경로가 빈 메일 칸을 **자동으로 채운다**(백엔드 `placeholder_email`): 홈페이지
 * SSO `@homepage.local` · 무료체험 `@trial.alpha*.local` · 이관 `@migrated.finq.local` ·
 * ★어드민이 만든 유료 회원 `@payment.alpha.local`★. 전부 `.local` 이라 메일이 못 나간다.
 * 그 고객에게 「메일 주소가 등록되어 있어야 받으실 수 있고」 는 ★조건을 통과한 것처럼★
 * 읽혀, 영영 오지 않는 메일함을 기다리게 했다.
 */
describe('메일이 닿을 수 없는 회원에게 적는 말', () => {
  it('「받을 수 없다」 를 분명히 적는다', () => {
    const t = expiryNoticeText(false);
    expect(t).toContain('받으실 수 없습니다');
    expect(t).not.toContain('메일 주소가 등록되어 있어야');
  });

  it('★실제로 오는 두 곳을 가리킨다★ — 앱 「알림」 과 푸시', () => {
    const t = expiryNoticeText(false);
    expect(t).toContain('앱 「알림」');
    expect(t).toContain('푸시');
  });

  it('시점 셋과 푸시 토글은 그대로 적는다 — 잃는 사실이 0개다', () => {
    const t = expiryNoticeText(false);
    for (const p of EXPIRY_NOTICE_POINTS) expect(t).toContain(p);
    expect(t).toContain(EXPIRY_PUSH_TOGGLE_PATH);
    expect(t.startsWith('※')).toBe(true);
  });

  it('★폰에 없는 길로 보내지 않는다★ 메일 주소를 고치는 자리는 폰에 0곳이다', () => {
    const t = expiryNoticeText(false);
    expect(t).not.toContain('마이페이지');
    expect(t).not.toMatch(/설정 → (내 정보|프로필|계정)/);
    expect(t).toContain('고객센터');
  });

  it('없는 채널을 약속하지 않는다', () => {
    const t = expiryNoticeText(false);
    expect(t).not.toMatch(/텔레그램|디스코드|슬랙|외부 알림 채널/);
    expect(t).not.toMatch(/반드시|무조건|항상/);
  });

  it('★주소 자체는 적지 않는다★ — 서버가 불리언만 준다(PII)', () => {
    expect(expiryNoticeText(false)).not.toContain('@');
  });

  it('세 갈래가 서로 다른 글자다 — 배선이 빠지면 빨강이다', () => {
    const miss = expiryNoticeText(undefined);
    const yes = expiryNoticeText(true);
    const no = expiryNoticeText(false);
    expect(miss).toBe(yes);
    expect(no).not.toBe(yes);
  });
});

describe('이 시험이 실제로 무엇을 잡는지(변이 확인)', () => {
  it('옛 문구였다면 D-7·D+3 검사가 둘 다 걸린다', () => {
    const old = '※ 라이선스 만료 D-7 / D-3 / D-1 / D-0 / D+3 시점에 자동 알림 발송됩니다.';
    expect(old).toContain('D-7');   // ← 지금 문구는 이걸 통과하지 못한다
    expect(old).toContain('D+3');
    expect(expiryNoticeText()).not.toBe(old);
  });
});
