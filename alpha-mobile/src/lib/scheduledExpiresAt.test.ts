import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scheduledExpiresText } from './scheduledExpiresAt';

describe('scheduledExpiresText — 만료 칸은 기기 시간대가 아니라 KST 다', () => {
  it('UTC 로 온 값을 KST 로 적는다 (+09:00)', () => {
    expect(scheduledExpiresText('2026-09-30T06:30:00+00:00')).toBe('09/30 15:30 KST');
  });

  it('offset 이 없으면 UTC 로 읽는다 — 서버 컬럼이 naive 로 나오는 회', () => {
    expect(scheduledExpiresText('2026-09-30T06:30:00')).toBe('09/30 15:30 KST');
  });

  it('★기기 시간대가 무엇이든 같은 값이다★ +09:00 으로 준 값도 그대로', () => {
    expect(scheduledExpiresText('2026-09-30T15:30:00+09:00')).toBe('09/30 15:30 KST');
  });

  it('같은 카드의 실패 시각 줄과 같은 꼴이다 — MM/DD HH:MM KST', () => {
    expect(scheduledExpiresText('2026-10-01T00:05:00+00:00')).toMatch(/^\d{2}\/\d{2} \d{2}:\d{2} KST$/);
  });

  it('자정을 넘겨 날짜가 바뀌는 회도 KST 날짜로 적는다', () => {
    // UTC 2026-09-30 15:10 → KST 2026-10-01 00:10
    expect(scheduledExpiresText('2026-09-30T15:10:00+00:00')).toBe('10/01 00:10 KST');
  });

  it('서버가 안 준 값은 종전대로 `-` 다', () => {
    expect(scheduledExpiresText(null)).toBe('-');
    expect(scheduledExpiresText(undefined)).toBe('-');
    expect(scheduledExpiresText('   ')).toBe('-');
  });

  it('★§178★ 값이 있는데 못 읽으면 `-` 로 덮지 않고 원문을 보여 준다', () => {
    // `-` 는 「만료가 없다」로 읽힌다 — 사실이 아니다.
    expect(scheduledExpiresText('만료 미상')).toBe('만료 미상');
    // 종전 코드는 이 회에 `Invalid Date` 를 찍었다.
    expect(scheduledExpiresText('만료 미상')).not.toBe('Invalid Date');
  });
});

/**
 * ★화면이 실제로 이 한 벌을 쓰는지 못박는다★ 규칙을 만들어 두고 화면이 제 사본을
 * 들고 있으면 고친 것이 아니다. 그리고 이 화면에서 `Intl` 옵션에 기대어 시각을
 * 찍던 자리가 **0곳**이어야 한다 — Hermes 에서 동작을 확인한 바가 없는 경로다
 * (`scheduledFailAt.ts` 머리말).
 */
describe('전략 카드가 이 한 벌을 쓴다', () => {
  const screen = resolve(__dirname, '../../app/(tabs)/scheduled.tsx');

  it('화면 파일이 있다', () => {
    expect(existsSync(screen), `화면을 못 찾았다: ${screen}`).toBe(true);
  });

  it('만료 칸이 scheduledExpiresText 를 부른다', () => {
    const src = readFileSync(screen, 'utf8');
    expect(src).toContain("from '../../src/lib/scheduledExpiresAt'");
    expect(src).toContain('scheduledExpiresText(s.expires_at)');
  });

  it('만료 칸이 기기 시간대로 되돌아가지 않는다 — expires_at 에 toLocale* 가 0곳', () => {
    const src = readFileSync(screen, 'utf8');
    // 숫자 서식(`Math.round(x).toLocaleString()`)은 시각이 아니므로 여기서 세지 않는다.
    // 시각을 `Intl` 옵션으로 찍던 자리는 이 화면에 그 한 줄뿐이었다.
    expect(src).not.toMatch(/new Date\(s\.expires_at\)/);
  });
});
