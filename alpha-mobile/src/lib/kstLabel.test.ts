/**
 * `kstLabel` — 서버 시각을 KST 로 못 박아 적는 한 벌.
 *
 * ★무엇을 못 박는가★
 *  ⑴ 기기 시간대가 무엇이든 같은 값이 나온다(고정 +09:00 산술 · `Intl` 0건).
 *  ⑵ offset 이 없는 문자열(naive `TIMESTAMP` 컬럼)은 **UTC 로** 읽는다 —
 *     JS 기본 파싱처럼 로컬로 읽으면 KST 기기에서도 9시간 어긋난다.
 *  ⑶ 못 읽는 값은 빈 문자열이다(§178 — 지어내지 않는다).
 */
import { describe, it, expect } from 'vitest';
import { kstDayTimeLabel, kstStampLabel, kstTimeLabel, parseServerTime } from './kstLabel';
import { scheduledFailAtLabel, parseFailAt } from './scheduledFailAt';

describe('parseServerTime', () => {
  it('offset 이 붙어 있으면 그대로 읽는다', () => {
    expect(parseServerTime('2026-09-24T04:41:22+00:00')?.toISOString())
      .toBe('2026-09-24T04:41:22.000Z');
    expect(parseServerTime('2026-09-24T13:41:22+09:00')?.toISOString())
      .toBe('2026-09-24T04:41:22.000Z');
  });

  it('offset 이 없으면 UTC 로 읽는다 — 로컬로 읽지 않는다', () => {
    expect(parseServerTime('2026-09-24T04:41:22')?.toISOString())
      .toBe('2026-09-24T04:41:22.000Z');
  });

  it("공백으로 나뉜 'YYYY-MM-DD HH:MM:SS' 도 읽는다", () => {
    expect(parseServerTime('2026-09-24 04:41:22')?.toISOString())
      .toBe('2026-09-24T04:41:22.000Z');
  });

  it('없거나 못 읽으면 null 이다', () => {
    expect(parseServerTime(null)).toBeNull();
    expect(parseServerTime(undefined)).toBeNull();
    expect(parseServerTime('')).toBeNull();
    expect(parseServerTime('   ')).toBeNull();
    expect(parseServerTime('어제')).toBeNull();
    expect(parseServerTime(123 as unknown as string)).toBeNull();
  });
});

describe('kstTimeLabel — 시:분만', () => {
  it('UTC 04:41 은 KST 13:41 이다', () => {
    expect(kstTimeLabel('2026-09-24T04:41:22+00:00')).toBe('13:41 KST');
  });

  it('offset 이 없어도 같은 값이다 — 9시간 이르게 찍히지 않는다', () => {
    expect(kstTimeLabel('2026-09-24T04:41:22')).toBe('13:41 KST');
  });

  it('날짜가 넘어가는 회도 KST 기준으로 찍는다', () => {
    // UTC 23:10 → KST 다음날 08:10
    expect(kstTimeLabel('2026-09-24T23:10:00Z')).toBe('08:10 KST');
  });

  it('한 자리 시·분은 0 을 채운다', () => {
    expect(kstTimeLabel('2026-09-24T00:05:00Z')).toBe('09:05 KST');
  });

  it('못 읽으면 빈 문자열이다 — 화면이 괄호째 안 그린다', () => {
    expect(kstTimeLabel(null)).toBe('');
    expect(kstTimeLabel('')).toBe('');
    expect(kstTimeLabel('방금')).toBe('');
  });
});

describe('kstDayTimeLabel — 월/일 시:분', () => {
  it('PC 와 같은 꼴이다', () => {
    expect(kstDayTimeLabel('2026-09-11T06:42:00Z')).toBe('09/11 15:42 KST');
  });

  it('날짜가 넘어가면 날짜도 KST 기준으로 바뀐다', () => {
    expect(kstDayTimeLabel('2026-09-30T23:10:00Z')).toBe('10/01 08:10 KST');
  });

  it('못 읽으면 빈 문자열이다', () => {
    expect(kstDayTimeLabel(undefined)).toBe('');
  });
});

describe('종전 이름은 그대로 같은 값을 낸다 — 판정이 두 벌이 아니다', () => {
  it('scheduledFailAtLabel 은 kstDayTimeLabel 과 같다', () => {
    for (const iso of ['2026-09-11T06:42:00Z', '2026-09-30T23:10:00', '', '어제']) {
      expect(scheduledFailAtLabel(iso)).toBe(kstDayTimeLabel(iso));
    }
  });

  it('parseFailAt 은 parseServerTime 과 같다', () => {
    expect(parseFailAt('2026-09-24 04:41:22')?.toISOString())
      .toBe(parseServerTime('2026-09-24 04:41:22')?.toISOString());
  });
});

describe('kstStampLabel — 해까지 붙은 일어난 때', () => {
  it('PC `scheduledFailAt.kstStampLabel` 과 같은 꼴이다', () => {
    expect(kstStampLabel('2026-09-24T04:38:00Z')).toBe('26/09/24 13:38 KST');
  });

  it('offset 이 없어도 UTC 로 읽는다 — 9시간 이르게 찍히지 않는다', () => {
    // 이 한 줄이 「기기 로컬로 파싱하던 종전 코드」를 잡는다. 로컬(KST)로 읽으면
    // 09/24 23:50 이 되어 **날짜가 하루 어긋난다.**
    expect(kstStampLabel('2026-09-24T23:50:00')).toBe('26/09/25 08:50 KST');
  });

  it('epoch ms 도 받는다 — 오류 기록은 폰이 제 손으로 찍은 밀리초다', () => {
    expect(kstStampLabel(Date.UTC(2026, 8, 24, 4, 38))).toBe('26/09/24 13:38 KST');
  });

  it('Date 도 받는다', () => {
    expect(kstStampLabel(new Date('2026-01-02T15:04:00Z'))).toBe('26/01/03 00:04 KST');
  });

  it('해가 바뀌는 회도 KST 기준이다', () => {
    expect(kstStampLabel('2026-12-31T16:00:00Z')).toBe('27/01/01 01:00 KST');
  });

  it('못 읽으면 빈 문자열이다 — 화면이 그 자리를 안 그린다', () => {
    expect(kstStampLabel(null)).toBe('');
    expect(kstStampLabel(undefined)).toBe('');
    expect(kstStampLabel('')).toBe('');
    expect(kstStampLabel('어제')).toBe('');
    expect(kstStampLabel(new Date('어제'))).toBe('');
    expect(kstStampLabel(Number.NaN)).toBe('');
  });

  it('시간대를 반드시 적는다 — 어긋난 줄도 모르는 일이 없게', () => {
    expect(kstStampLabel('2026-09-24T04:38:00Z').endsWith(' KST')).toBe(true);
  });
});
