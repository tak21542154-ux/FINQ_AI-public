import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  timelineRowSubtitleLines,
  TIMELINE_ROW_SUBTITLE_LINES,
} from './timelineRowSubtitleLines';
import { timelineBlockedRow } from './timelineListState';
import { NOTIFICATION_ROW_BODY_LINES } from './notificationRowBodyLines';

/**
 * ★폰 「📜 내 기록」 보충줄의 붙박이 2줄이 ⟪차단 사유⟫ 를 잘랐다 — 재서 적은 뒤 고친다★
 *
 * 이 파일이 재는 것은 다섯이다 ::
 *   ⑴ 차단 줄은 ★종전 2줄보다 길다★ — 지어낸 문제가 아니라 글자 수가 그렇다.
 *   ⑵ 차단이 아닌 줄은 ★한 픽셀도 안 바뀐다★ (체결·사유·활동 기록·구버전 서버).
 *   ⑶ 판정을 ★베끼지 않았다★ — `timelineBlockedRow` 그 함수를 부른다.
 *   ⑷ ★화면이 실제로 부르는가★ — 배선이 빠지면 고객 화면은 안 바뀐다. 폰은 vitest
 *      렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면 넘기지 않고 던진다(§178).
 *   ⑸ 실측의 밑수(`fs 12` = `FontSize.sm`)가 그대로인가 — 바뀌면 머리주석의 표가
 *      거짓이 되므로 시험이 먼저 깨져야 한다.
 */

/** 서버가 짓는 차단 보충줄 그대로(`audit_service._blocked_reason` — 종목은 제목으로 빠진다). */
const BLOCKED_LICENSE_SUB =
  '라이선스가 만료되었거나 유효하지 않습니다 — 보유분의 손절·익절은 계속 관리합니다.';
const BLOCKED_LIMIT_DAILY_SUB =
  '일일 매수 한도 초과 (현재 8,000,000원 + 1,200,000원 > 10,000,000원)';
/** 이 고침이 건드리지 않아야 하는 쪽. */
const FILL_SUB = '체결 70,000원';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/** 통짜 경로를 적지 않는다 — `scripts/check_tracked_imports.py` 가 import 로 읽는다. */
const SCREEN = ['app', 'timeline.tsx'].join('/');
const LIB_MODULE = 'timelineRowSubtitleLines';

describe('timelineRowSubtitleLines — 차단 사유가 잘리지 않는다', () => {
  it('차단 줄은 세 줄까지 선다 — 실측 최악이 3줄이다', () => {
    expect(timelineRowSubtitleLines({ result: 'BLOCKED_LICENSE' })).toBe(3);
    expect(
      timelineRowSubtitleLines({ result: `BLOCKED_LIMIT — ${BLOCKED_LIMIT_DAILY_SUB}` }),
    ).toBe(3);
    expect(TIMELINE_ROW_SUBTITLE_LINES.blocked).toBe(3);
  });

  it('차단 줄이 종전 2줄보다 길다 — 지어낸 문제가 아니다', () => {
    // 실측 폭 260px·fs 12 에서 46자·54자는 2줄을 넘는 배율이 있다(머리주석 표).
    expect(BLOCKED_LICENSE_SUB.length).toBeGreaterThan(FILL_SUB.length * 3);
    expect(BLOCKED_LIMIT_DAILY_SUB.length).toBeGreaterThan(40);
    // 잘려 나가던 꼬리가 하필 이 말이다 — 만료 고객이 읽어야 하는 유일한 한 마디.
    expect(BLOCKED_LICENSE_SUB).toContain('보유분의 손절·익절은 계속 관리합니다.');
  });

  it('차단이 아닌 줄은 종전 2줄 그대로다 — 0픽셀', () => {
    expect(TIMELINE_ROW_SUBTITLE_LINES.default).toBe(2);
    expect(timelineRowSubtitleLines({ result: 'SUCCESS' })).toBe(2);
    expect(timelineRowSubtitleLines({ result: 'CONSENT' })).toBe(2);
    expect(timelineRowSubtitleLines({ result: 'FAILED' })).toBe(2);
    // 활동 기록 줄(STRATEGY_PAUSE 등)은 `result` 칸이 아예 없다.
    expect(timelineRowSubtitleLines({ type: 'STRATEGY_PAUSE' })).toBe(2);
  });

  it('모르면 종전 그대로다 — 구버전 서버·raw 없는 회(§178)', () => {
    expect(timelineRowSubtitleLines(undefined)).toBe(2);
    expect(timelineRowSubtitleLines(null)).toBe(2);
    expect(timelineRowSubtitleLines({})).toBe(2);
    expect(timelineRowSubtitleLines('BLOCKED_LICENSE')).toBe(2); // 객체가 아니면 모른다
  });

  it('판정을 베끼지 않았다 — `timelineBlockedRow` 그 함수와 한 글자도 안 갈린다', () => {
    const raws: unknown[] = [
      { result: 'BLOCKED_LICENSE' },
      { result: 'BLOCKED_LIMIT — 종목당 주문 한도 초과 (1,200,000원 > 1,000,000원)' },
      { result: 'SUCCESS' },
      { result: '' },
      {},
      undefined,
    ];
    for (const raw of raws) {
      const expected = timelineBlockedRow(raw)
        ? TIMELINE_ROW_SUBTITLE_LINES.blocked
        : TIMELINE_ROW_SUBTITLE_LINES.default;
      expect(timelineRowSubtitleLines(raw)).toBe(expected);
    }
    // 접두만 본다 — 뒷날 매도 쪽에 같은 문이 생겨도 함께 열린다.
    expect(timelineRowSubtitleLines({ result: 'BLOCKED_SOMETHING_NEW' })).toBe(3);
  });

  it('알림함의 수를 베껴 오지 않았다 — 두 화면의 실측이 다르다', () => {
    // 알림함 본문은 종목 이름이 앞에 붙어(61~72자) 최악이 4줄이고,
    // 타임라인 보충줄은 사유만 남아(23~54자) 최악이 3줄이다.
    expect(NOTIFICATION_ROW_BODY_LINES.blocked).toBe(4);
    expect(TIMELINE_ROW_SUBTITLE_LINES.blocked).toBeLessThan(
      NOTIFICATION_ROW_BODY_LINES.blocked,
    );
    // 안 바꾸는 쪽은 두 화면이 같다.
    expect(TIMELINE_ROW_SUBTITLE_LINES.default).toBe(NOTIFICATION_ROW_BODY_LINES.default);
  });

  it('화면이 실제로 이 한 벌을 부른다 — 배선이 없으면 고객 화면은 안 바뀐다', () => {
    const screen = src(SCREEN);
    expect(screen).toContain(LIB_MODULE);
    expect(screen).toMatch(
      /numberOfLines=\{timelineRowSubtitleLines\(item\.raw\)\}/,
    );
    // 보충줄에 붙박이 2줄이 남아 있으면 이 고침은 반쪽이다.
    const subtitleLine = screen
      .split('\n')
      .find((l) => l.includes('styles.subtitle') && l.includes('numberOfLines'));
    expect(subtitleLine).toBeTruthy();
    expect(subtitleLine).not.toContain('numberOfLines={2}');
  });

  it('실측의 밑수가 그대로다 — 보충줄은 `FontSize.sm`(12) 이다', () => {
    const theme = src(['constants', 'colors.ts'].join('/'));
    expect(theme).toMatch(/sm:\s*12/);
    const screen = src(SCREEN);
    expect(screen).toMatch(/subtitle:\s*\{[^}]*fontSize:\s*FontSize\.sm/);
  });
});
