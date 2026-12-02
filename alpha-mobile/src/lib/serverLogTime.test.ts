/**
 * `serverLogTime` — 서버 로그 시각을 **KST 로 못 박아** 적는지 잰다.
 *
 * ★이제 글자를 박아 둘 수 있다★ 종전 시험은 「같은 순간의 두 표기가 같은 줄인가」로만
 * 쟀다 — 판정이 **기기 시간대**였으므로 `09-14 13:52` 같은 글자를 박으면 시험 기계의
 * 표준시에 따라 갈렸기 때문이다. 판정이 KST 고정 산술(`kstLabel`)로 바뀌었으므로
 * 어느 기계에서도 같은 글자가 나온다 — 그래서 **시각 자체**를 못 박아 잰다.
 * (그 「같은 순간」 시험도 지우지 않고 그대로 둔다 — 문자열 자르기가 되살아나면
 *  거기서 먼저 갈린다.)
 */
import { describe, it, expect } from 'vitest';
import { serverLogTime } from './serverLogTime';

describe('serverLogTime', () => {
  it('★같은 순간이면 오프셋 표기가 달라도 같은 줄이다★ (종전 자르기는 여기서 아홉 시간 갈렸다)', () => {
    // 2026-09-14T04:52:41Z == 2026-09-14T13:52:41+09:00 — 같은 순간이다.
    const utc = serverLogTime('2026-09-14T04:52:41+00:00');
    const kst = serverLogTime('2026-09-14T13:52:41+09:00');
    expect(utc).toBe(kst);
    // 자른 값("09-14 04:52")을 그대로 쓰지 않는다는 뜻이기도 하다.
    expect(utc === '09-14 04:52' && kst === '09-14 13:52').toBe(false);
  });

  it('★기기 시간대가 아니라 KST 다★ — 시간대를 글자로 적는다', () => {
    // 이 기대값은 시험 기계의 표준시와 무관하다. 기기 시간대로 찍던 종전 판정은
    // KST 기계에서만 우연히 통과했다.
    expect(serverLogTime('2026-09-14T04:52:41+00:00')).toBe('09/14 13:52 KST');
    // 자정을 넘는 회 — UTC 로는 13일, KST 로는 14일이다.
    expect(serverLogTime('2026-09-13T16:10:00+00:00')).toBe('09/14 01:10 KST');
  });

  it('★offset 이 없는 값도 UTC 로 읽는다★ (naive TIMESTAMP 컬럼이 있다)', () => {
    // 종전 `new Date(s)` 는 이 값을 **기기 로컬**로 읽어, KST 가 아닌 기기에서 어긋났다.
    expect(serverLogTime('2026-09-14T04:52:41')).toBe('09/14 13:52 KST');
    // 서버가 공백으로 구분해 내는 회도 같다.
    expect(serverLogTime('2026-09-14 04:52:41')).toBe('09/14 13:52 KST');
  });

  it('★폰의 다른 시각 칸과 같은 잣대다★ (한 앱에 두 시간대를 섞지 않는다)', () => {
    // 체결 시각·AI 스캔 시각이 쓰는 `kstDayTimeLabel` 과 같은 꼴이어야 한다.
    expect(serverLogTime('2026-09-14T04:52:41+00:00')).toMatch(/^\d{2}\/\d{2} \d{2}:\d{2} KST$/);
  });

  it('★§178★ 시각이 없으면 지어내지 않는다', () => {
    expect(serverLogTime(null)).toBe('-');
    expect(serverLogTime(undefined)).toBe('-');
    expect(serverLogTime('')).toBe('-');
    expect(serverLogTime('   ')).toBe('-');
  });

  it('★§178★ 못 읽히는 값에 시각을 지어 붙이지 않고 원문을 되읊는다', () => {
    expect(serverLogTime('not-a-date')).toBe('-date');
  });
});
