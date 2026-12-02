import { describe, it, expect } from 'vitest';
import {
  NO_LICENSE_LINES,
  licenseDateTextKst,
  licenseDaysBadgeText,
  licenseHeadNotice,
  licenseKeyMasked,
} from './licenseHeadNotice';

describe('licenseDateTextKst', () => {
  it('KST 날짜로 적는다 — 서버가 KST 로 남은 일수를 세기 때문', () => {
    // 2026-09-11T15:30:00Z = KST 2026-09-12 00:30
    expect(licenseDateTextKst('2026-09-11T15:30:00Z')).toBe('2026년 9월 12일');
  });
  it('UTC 낮 시각은 같은 날이다', () => {
    expect(licenseDateTextKst('2026-09-12T01:00:00Z')).toBe('2026년 9월 12일');
  });
  it('못 읽으면 null — 날짜를 지어내지 않는다', () => {
    expect(licenseDateTextKst(null)).toBeNull();
    expect(licenseDateTextKst(undefined)).toBeNull();
    expect(licenseDateTextKst('')).toBeNull();
    expect(licenseDateTextKst('언젠가')).toBeNull();
  });
});

describe('licenseDaysBadgeText', () => {
  it('남은 날은 D-n', () => {
    expect(licenseDaysBadgeText(5)).toBe('D-5');
  });
  it('0 은 오늘 만료', () => {
    expect(licenseDaysBadgeText(0)).toBe('오늘 만료');
  });
  it('음수는 이미 지났다', () => {
    expect(licenseDaysBadgeText(-2)).toBe('D+2 (만료됨)');
  });
  it('숫자가 아니면 null — 우리가 세지 않는다', () => {
    expect(licenseDaysBadgeText(null)).toBeNull();
    expect(licenseDaysBadgeText(undefined)).toBeNull();
    expect(licenseDaysBadgeText(Number.NaN)).toBeNull();
    expect(licenseDaysBadgeText(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe('licenseHeadNotice — 활성 라이선스가 있을 때', () => {
  const dto = {
    has_license: true,
    license_label: '🏆 프로',
    license_type: 'pro',
    end_date: '2026-09-11T15:30:00Z',
    days_left: 5,
  };

  it('등급 이름은 서버가 쓴 그대로다', () => {
    expect(licenseHeadNotice(dto).planLabel).toBe('🏆 프로');
  });
  it('만료일과 D-day 를 그린다', () => {
    const n = licenseHeadNotice(dto);
    expect(n.caption).toBe('현재 등급');
    expect(n.tone).toBe('active');
    expect(n.lines).toEqual(['만료일: 2026년 9월 12일']);
    expect(n.daysBadge).toBe('D-5');
  });
  it('만료일을 못 읽으면 그 줄을 뺀다 — 「—」 를 그리지 않는다', () => {
    const n = licenseHeadNotice({ ...dto, end_date: null });
    expect(n.lines).toEqual([]);
    expect(n.daysBadge).toBe('D-5'); // 남은 일수는 서버가 줬으므로 그대로 그린다
  });

  // ★시작일·라이선스 키 — 서버가 진작부터 주던 두 칸(2026-10-08 · 조각 `ᵈʳᵛ-ˡᶜᵏᵉʸˢᵗᵃʳᵗ`)★
  //   `account.py:293`(`license_key`)·`:304`(`start_date`) 가 늘 실려 왔는데 폰은
  //   읽는 자리가 0곳이었다. PC 는 같은 두 칸을 적는다(`MyLicenseModal.tsx:153-155`).
  it('시작일과 라이선스 키를 만료일 아래에 적는다 — PC 와 같은 순서', () => {
    const n = licenseHeadNotice({
      ...dto,
      start_date: '2026-08-11T15:30:00Z',
      license_key: 'FINQ-PRO-2026-ABCD-1234',
    });
    expect(n.lines).toEqual([
      '만료일: 2026년 9월 12일',
      '시작일: 2026년 8월 12일',
      '라이선스 키: FINQ…1234',
    ]);
  });
  it('서버가 안 준 칸은 줄이 0개다 — 종전 화면과 똑같다(§178)', () => {
    expect(licenseHeadNotice(dto).lines).toEqual(['만료일: 2026년 9월 12일']);
    expect(licenseHeadNotice({ ...dto, start_date: null, license_key: null }).lines)
      .toEqual(['만료일: 2026년 9월 12일']);
  });
  it('만료일만 못 읽어도 나머지 두 줄은 선다', () => {
    const n = licenseHeadNotice({
      ...dto, end_date: null, start_date: '2026-08-11T15:30:00Z', license_key: 'FINQ-PRO-2026-ABCD-1234',
    });
    expect(n.lines).toEqual(['시작일: 2026년 8월 12일', '라이선스 키: FINQ…1234']);
  });
  it('시작일도 KST 로 적는다 — 만료일과 같은 자', () => {
    // 2026-08-11T15:30:00Z = KST 2026-08-12 00:30
    expect(licenseHeadNotice({ ...dto, start_date: '2026-08-11T15:30:00Z' }).lines[1])
      .toBe('시작일: 2026년 8월 12일');
  });
  it('라이선스가 없을 때는 키도 시작일도 적지 않는다', () => {
    const n = licenseHeadNotice({
      has_license: false, license_label: '🎯 무료체험',
      start_date: '2026-08-11T15:30:00Z', license_key: 'FINQ-PRO-2026-ABCD-1234',
    });
    expect(n.lines).toEqual([...NO_LICENSE_LINES]);
  });
  it('남은 일수를 안 주면 배지를 안 그린다', () => {
    expect(licenseHeadNotice({ ...dto, days_left: null }).daysBadge).toBeNull();
  });
  it('등급 이름이 없으면 type, 그것도 없으면 지어내지 않는다', () => {
    expect(licenseHeadNotice({ ...dto, license_label: '  ' }).planLabel).toBe('pro');
    expect(licenseHeadNotice({ has_license: true }).planLabel).toBe('라이선스');
  });
});

describe('licenseHeadNotice — 활성 라이선스가 없을 때 (조각 ㉡-3ᵇ)', () => {
  // 서버가 실제로 주는 것: account.py:236
  const dto = {
    has_license: false,
    license_label: '🎯 무료체험',
    license_type: 'trial',
    end_date: null,
    days_left: null,
  };

  it('★서버가 한 적 없는 「무료체험 진행 중」을 말하지 않는다★', () => {
    const n = licenseHeadNotice(dto);
    for (const line of n.lines) {
      expect(line).not.toContain('진행 중');
    }
    expect(n.lines.join(' ')).not.toContain('무료체험 진행');
  });
  it('없다는 사실과, 지금 적용되는 것이 무엇인지만 적는다', () => {
    const n = licenseHeadNotice(dto);
    expect(n.tone).toBe('none');
    expect(n.caption).toBe('지금 적용되는 등급');
    expect(n.lines).toEqual([...NO_LICENSE_LINES]);
    expect(n.lines[0]).toContain('활성 라이선스가 없습니다');
  });
  it('요금을 볼 수 있는 자리를 알려 준다 — 폰 안에 실제로 있는 곳이다', () => {
    expect(licenseHeadNotice(dto).lines.join(' ')).toContain('라이센스 / 구독 등급');
  });
  it('기간이 있는 것처럼 말하지 않는다 — D-day 배지 없음', () => {
    expect(licenseHeadNotice(dto).daysBadge).toBeNull();
    // 서버가 실수로 숫자를 줘도 라이선스가 없으면 기간을 그리지 않는다
    expect(licenseHeadNotice({ ...dto, days_left: 3 }).daysBadge).toBeNull();
  });
  it('등급 이름은 서버가 준 그대로 둔다 — 그 등급의 한도가 실제로 적용되기 때문', () => {
    // instance_manager.get_user_license_type(): 활성 행이 없으면 "trial" 을 먹인다
    expect(licenseHeadNotice(dto).planLabel).toBe('🎯 무료체험');
  });
});

describe('licenseHeadNotice — 서버가 말해 주지 않았을 때', () => {
  it('있다고도 없다고도 하지 않는다', () => {
    const n = licenseHeadNotice({ license_label: '🎯 무료체험' });
    expect(n.tone).toBe('unknown');
    expect(n.lines).toEqual([]);
    expect(n.daysBadge).toBeNull();
    expect(n.planLabel).toBe('🎯 무료체험');
  });
  it('응답 자체가 없어도 터지지 않는다', () => {
    expect(licenseHeadNotice(null).tone).toBe('unknown');
    expect(licenseHeadNotice(undefined).lines).toEqual([]);
  });
});

describe('licenseKeyMasked — PC 와 같은 규칙으로 가린다', () => {
  it('앞 4자 + … + 뒤 4자', () => {
    expect(licenseKeyMasked('FINQ-PRO-2026-ABCD-1234')).toBe('FINQ…1234');
  });
  it('12자 이하는 가릴 자리가 없어 그대로 적는다', () => {
    expect(licenseKeyMasked('FINQ-1234567')).toBe('FINQ-1234567');
    expect(licenseKeyMasked('ABCD')).toBe('ABCD');
  });
  it('13자부터 가린다 — 경계', () => {
    expect(licenseKeyMasked('ABCDEFGHIJKLM')).toBe('ABCD…JKLM');
  });
  it('앞뒤 공백은 떼고 본다', () => {
    expect(licenseKeyMasked('  FINQ-PRO-2026-ABCD-1234  ')).toBe('FINQ…1234');
  });
  it('없으면 null — 키를 지어내지 않는다', () => {
    expect(licenseKeyMasked(null)).toBeNull();
    expect(licenseKeyMasked(undefined)).toBeNull();
    expect(licenseKeyMasked('')).toBeNull();
    expect(licenseKeyMasked('   ')).toBeNull();
  });
});
