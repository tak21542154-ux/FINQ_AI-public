import { describe, it, expect } from 'vitest';
import {
  LICENSE_EXPIRY_NOTICE_DAYS,
  licenseEndDateText,
  licenseExpiryBanner,
} from './licenseExpiryBanner';

describe('licenseEndDateText', () => {
  it('KST 날짜로 적는다 — 서버가 KST 로 남은 일수를 세기 때문', () => {
    // 2026-09-11T15:30:00Z = KST 2026-09-12 00:30
    expect(licenseEndDateText('2026-09-11T15:30:00Z')).toBe('2026년 9월 12일까지');
  });
  it('UTC 낮 시각은 같은 날이다', () => {
    expect(licenseEndDateText('2026-09-12T01:00:00Z')).toBe('2026년 9월 12일까지');
  });
  it('못 읽으면 null — 날짜를 지어내지 않는다', () => {
    expect(licenseEndDateText(null)).toBeNull();
    expect(licenseEndDateText(undefined)).toBeNull();
    expect(licenseEndDateText('')).toBeNull();
    expect(licenseEndDateText('언젠가')).toBeNull();
  });
});

describe('licenseExpiryBanner — 아무 말도 하지 않는 경우 (§178)', () => {
  it('응답이 없으면 그리지 않는다', () => {
    expect(licenseExpiryBanner(null)).toBeNull();
    expect(licenseExpiryBanner(undefined)).toBeNull();
  });
  it('ok:false 면 그리지 않는다', () => {
    expect(licenseExpiryBanner({ ok: false, days_left: 1 })).toBeNull();
  });
  it('활성 라이선스가 없으면 그리지 않는다', () => {
    expect(licenseExpiryBanner({ ok: true, has_license: false, days_left: 2 })).toBeNull();
  });
  it('남은 일수를 모르면 그리지 않는다 — 우리가 계산해 채우지 않는다', () => {
    expect(licenseExpiryBanner({ ok: true, has_license: true, days_left: null })).toBeNull();
    expect(licenseExpiryBanner({ ok: true, has_license: true })).toBeNull();
    expect(
      licenseExpiryBanner({ ok: true, has_license: true, days_left: Number.NaN }),
    ).toBeNull();
  });
  it('아직 멀면 그리지 않는다 — "넉넉합니다" 같은 안심도 안 한다', () => {
    expect(
      licenseExpiryBanner({ ok: true, has_license: true, days_left: LICENSE_EXPIRY_NOTICE_DAYS + 1 }),
    ).toBeNull();
    expect(licenseExpiryBanner({ ok: true, has_license: true, days_left: 365 })).toBeNull();
  });
});

describe('licenseExpiryBanner — 띄우는 경우', () => {
  const base = { ok: true, has_license: true, license_label: '🎯 무료체험' } as const;

  it('D-7 부터 뜬다 — 서버가 첫 만료 알림을 보내는 날과 같은 자', () => {
    const b = licenseExpiryBanner({ ...base, days_left: LICENSE_EXPIRY_NOTICE_DAYS });
    expect(b?.title).toBe('🎯 무료체험 만료 D-7');
    expect(b?.tone).toBe('warn');
  });
  it('D-3 이하는 urgent', () => {
    expect(licenseExpiryBanner({ ...base, days_left: 3 })?.tone).toBe('urgent');
    expect(licenseExpiryBanner({ ...base, days_left: 1 })?.tone).toBe('urgent');
  });
  it('D-4 는 아직 warn', () => {
    expect(licenseExpiryBanner({ ...base, days_left: 4 })?.tone).toBe('warn');
  });
  it('오늘 만료는 「만료 D+0」이 아니라 「오늘 만료」다', () => {
    const b = licenseExpiryBanner({ ...base, days_left: 0 });
    expect(b?.title).toBe('🎯 무료체험 오늘 만료');
    expect(b?.tone).toBe('urgent');
  });
  it('이미 지났으면 D+N 과 expired', () => {
    const b = licenseExpiryBanner({ ...base, days_left: -5 });
    expect(b?.title).toBe('🎯 무료체험 만료됨 (D+5)');
    expect(b?.tone).toBe('expired');
    expect(b?.daysLeft).toBe(-5);
  });
  it('만료일이 있으면 날짜와 안내를 함께 적는다', () => {
    const b = licenseExpiryBanner({ ...base, days_left: 2, end_date: '2026-09-09T14:59:00Z' });
    expect(b?.sub).toBe('2026년 9월 9일까지 · 눌러서 등급 · 요금 보기');
  });
  it('만료일을 못 읽으면 날짜 줄만 빠지고 배너는 남는다', () => {
    const b = licenseExpiryBanner({ ...base, days_left: 2, end_date: null });
    expect(b?.sub).toBe('눌러서 등급 · 요금 보기');
  });
  it('등급 이름을 서버가 안 주면 지어내지 않는다', () => {
    expect(licenseExpiryBanner({ ok: true, has_license: true, days_left: 1 })?.title)
      .toBe('라이선스 만료 D-1');
    expect(licenseExpiryBanner({ ok: true, has_license: true, days_left: 1, license_label: '   ' })?.title)
      .toBe('라이선스 만료 D-1');
  });
  it('등급 이름은 서버가 쓴 그대로 옮긴다 — 모르는 등급도 바꾸지 않는다', () => {
    expect(licenseExpiryBanner({ ...base, license_label: 'enterprise', days_left: 1 })?.title)
      .toBe('enterprise 만료 D-1');
  });
  it('소수 일수는 버림 — 서버가 정수를 주지만 방어한다', () => {
    expect(licenseExpiryBanner({ ...base, days_left: 2.7 })?.title).toBe('🎯 무료체험 만료 D-2');
  });
  it('has_license 를 안 주는 옛 응답도 남은 일수만 있으면 뜬다', () => {
    expect(licenseExpiryBanner({ days_left: 1 })?.tone).toBe('urgent');
  });
});
