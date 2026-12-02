import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  notificationRowBodyLines,
  NOTIFICATION_ROW_BODY_LINES,
} from './notificationRowBodyLines';
import { timelineBlockedRow } from './timelineListState';
import { NOTIFICATION_ROW_LINE_HEIGHTS } from './notificationRowLineHeight';

/**
 * ★폰 알림함 본문의 붙박이 2줄이 ⟪차단 사유⟫ 를 잘랐다 — 재서 적은 뒤 고친다★
 *
 * 이 파일이 재는 것은 다섯이다 ::
 *   ⑴ 차단 줄은 ★종전 2줄보다 길다★ — 지어낸 문제가 아니라 글자 수가 그렇다.
 *   ⑵ 차단이 아닌 줄은 ★한 픽셀도 안 바뀐다★ (체결·실패·공지·구버전 서버).
 *   ⑶ 판정을 ★베끼지 않았다★ — `timelineBlockedRow` 그 함수를 부른다.
 *   ⑷ ★화면이 실제로 부르는가★ — 배선이 빠지면 고객 화면은 안 바뀐다. 폰은 vitest
 *      렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면 넘기지 않고 던진다(§178).
 *   ⑸ 실측의 ★근거가 되는 밑수(fs 12 / lh 18)★ 가 그대로인가 — 바뀌면 머리주석의
 *      표가 거짓이 되므로 시험이 먼저 깨져야 한다.
 */

/** 서버가 짓는 차단 본문 그대로(`routes/notifications.py` :: `f"{sym_text} — {reason}"`). */
const BLOCKED_LICENSE_BODY =
  '삼성전자(005930) — 라이선스가 만료되었거나 유효하지 않습니다 — '
  + '보유분의 손절·익절은 계속 관리합니다.';
/** 체결 성공 본문 — 이 고침이 건드리지 않아야 하는 쪽. */
const FILL_BODY = '삼성전자(005930) 10주 @ 70,000원';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/** 통짜 경로를 적지 않는다 — `scripts/check_tracked_imports.py` 가 import 로 읽는다. */
const SCREEN = ['app', 'notifications.tsx'].join('/');
const LIB_MODULE = 'notificationRowBodyLines';

describe('재서 적은 사실 — 차단 본문은 2줄에 안 들어간다', () => {
  it('라이선스 차단 본문은 61자다 — 체결 본문(26자)의 두 배가 넘는다', () => {
    expect(BLOCKED_LICENSE_BODY.length).toBe(61);
    expect(FILL_BODY.length).toBe(26);
  });

  it('잘려 나가던 꼬리가 하필 «보유분은 계속 관리한다» 는 말이다', () => {
    // 이 꼬리를 못 읽은 고객은 ⟪방치된다⟫ 고 읽고 손으로 팔 수 있다.
    expect(BLOCKED_LICENSE_BODY.endsWith('보유분의 손절·익절은 계속 관리합니다.')).toBe(true);
  });

  it('실측의 밑수가 그대로다 — fs 12 / lh 18 (표의 근거)', () => {
    expect(NOTIFICATION_ROW_LINE_HEIGHTS.rowMessage).toBe(18);
  });
});

describe('차단 줄만 더 보여 준다', () => {
  it('BLOCKED_LICENSE 는 실측 최악인 4줄까지 연다', () => {
    expect(notificationRowBodyLines('BLOCKED_LICENSE')).toBe(4);
    expect(NOTIFICATION_ROW_BODY_LINES.blocked).toBe(4);
  });

  it('BLOCKED_LIMIT 은 사유가 이어 붙어도 같은 갈래다', () => {
    expect(
      notificationRowBodyLines('BLOCKED_LIMIT — 일일 매수 한도 초과 (오늘 8,000,000원 '
        + '+ 이번 1,200,000원 > 10,000,000원)'),
    ).toBe(4);
  });

  it('접두만 본다 — 뒷날 매도 쪽에 같은 문이 생겨도 열린다', () => {
    expect(notificationRowBodyLines('BLOCKED_SOMETHING_NEW')).toBe(4);
  });
});

describe('차단이 아닌 줄은 한 픽셀도 안 바뀐다', () => {
  it('체결 성공·실패·접수불명은 종전 2줄이다', () => {
    expect(notificationRowBodyLines('SUCCESS order_id=12345')).toBe(2);
    expect(notificationRowBodyLines('FAILED 주문가능금액 부족')).toBe(2);
    expect(notificationRowBodyLines('AMBIGUOUS_DISCONNECT')).toBe(2);
    expect(NOTIFICATION_ROW_BODY_LINES.default).toBe(2);
  });

  it('`raw_result` 를 안 주는 회(구버전 백엔드·저장된 공지)도 종전 2줄이다', () => {
    expect(notificationRowBodyLines(undefined)).toBe(2);
    expect(notificationRowBodyLines(null)).toBe(2);
    expect(notificationRowBodyLines('')).toBe(2);
  });

  it('숫자·객체·소문자 접두를 «차단» 으로 읽지 않는다', () => {
    expect(notificationRowBodyLines(0)).toBe(2);
    expect(notificationRowBodyLines({})).toBe(2);
    expect(notificationRowBodyLines('blocked_license')).toBe(2);
    expect(notificationRowBodyLines(' BLOCKED_LICENSE')).toBe(2);
  });
});

describe('판정을 베끼지 않았다 — 한 벌을 부른다', () => {
  it('타임라인과 같은 함수가 같은 답을 낸다', () => {
    for (const raw of ['BLOCKED_LICENSE', 'SUCCESS', '', 'BLOCKED_LIMIT — x']) {
      const expected = timelineBlockedRow({ result: raw })
        ? NOTIFICATION_ROW_BODY_LINES.blocked
        : NOTIFICATION_ROW_BODY_LINES.default;
      expect(notificationRowBodyLines(raw)).toBe(expected);
    }
  });

  it('접두 문자열을 이 모듈에 다시 적지 않았다', () => {
    const lib = src(['src', 'lib', `${LIB_MODULE}.ts`].join('/'));
    expect(lib).toContain('timelineBlockedRow');
    // 판정(접두 비교)은 저쪽 한 곳이다.
    expect(lib).not.toContain("startsWith('BLOCKED')");
  });
});

describe('화면이 실제로 부른다 — 배선', () => {
  it('알림함 본문이 이 계산으로 줄 수를 정한다', () => {
    const screen = src(SCREEN);
    expect(screen).toContain(LIB_MODULE);
    expect(screen).toContain('numberOfLines={notificationRowBodyLines(n.raw_result)}');
  });

  it('붙박이 `numberOfLines={2}` 가 본문 자리에 0건 남았다', () => {
    const screen = src(SCREEN);
    expect(screen).not.toContain('styles.rowMessage, rowMessageLH]} numberOfLines={2}');
  });
});
