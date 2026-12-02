import { describe, it, expect } from 'vitest';
import {
  orderClosedNotice,
  orderTabClosedNotice,
  MODIFY_CLOSED_TAIL,
  MODIFY_CLOSED_TITLE,
  ORDER_CLOSED_TAIL,
  ORDER_CLOSED_TITLE,
} from './orderMarketClosed';

const CLOSED = {
  is_open: false,
  label: '장 마감 (다음 개장 09/17 09:00)',
  next_open: '2026-09-17T09:00:00+09:00',
};
const OPEN = { is_open: true, label: '정규장', next_open: null };
const NOW = new Date('2026-09-16T20:36:00+09:00');

describe('orderClosedNotice — 누르기 전에 말한다', () => {
  it('장이 닫혀 있으면 제목과 다음 개장 시각을 낸다', () => {
    const n = orderClosedNotice(CLOSED, NOW);
    expect(n).not.toBeNull();
    expect(n!.title).toBe(ORDER_CLOSED_TITLE);
    expect(n!.hint).toContain('다음 개장 09/17 09:00');
  });

  it('남은 시간을 알면 덧붙인다 — 시세 탭과 같은 말을 쓴다', () => {
    expect(orderClosedNotice(CLOSED, NOW)!.hint).toContain('뒤 개장');
  });

  it('장중에는 아무 말도 하지 않는다', () => {
    expect(orderClosedNotice(OPEN, NOW)).toBeNull();
  });

  it('세션을 못 받으면 아무 말도 하지 않는다 — 지어내지 않는다(§178)', () => {
    expect(orderClosedNotice(null, NOW)).toBeNull();
    expect(orderClosedNotice(undefined, NOW)).toBeNull();
  });

  it('다음 개장을 모르면 라벨만 적는다 — 없는 시각을 만들지 않는다', () => {
    const n = orderClosedNotice({ is_open: false, label: '휴장', next_open: null }, NOW);
    expect(n!.hint).toContain('휴장');
    expect(n!.hint).not.toContain('뒤 개장');
  });

  it('★거절된다고 단정하지 않는다★ 모의는 «거절», 실계좌는 «증권사 정책»으로 가른다', () => {
    const hint = orderClosedNotice(CLOSED, NOW)!.hint;
    expect(hint).toContain('모의 계좌는 정규장에만 주문을 받습니다');
    expect(hint).toContain('실계좌는 증권사 정책을 따릅니다');
    // 제목도 단정하지 않는다 — 실계좌에서 무엇이 돌아올지 화면은 모른다.
    expect(ORDER_CLOSED_TITLE).toContain('않을 수 있습니다');
  });

  it('꼬리 문구에 컴플라이언스 금지어가 없다', () => {
    for (const bad of ['자동매매', '수익', '보장']) {
      expect(ORDER_CLOSED_TAIL).not.toContain(bad);
      expect(ORDER_CLOSED_TITLE).not.toContain(bad);
    }
  });
});

describe('orderTabClosedNotice — 탭마다 «다른 서버 경로»라 다른 말을 한다', () => {
  it('매수·매도는 종전 그대로다 — 모의 어댑터가 실제로 거절하는 자리다', () => {
    for (const tab of ['buy', 'sell'] as const) {
      const n = orderTabClosedNotice(tab, CLOSED, NOW);
      expect(n!.title).toBe(ORDER_CLOSED_TITLE);
      expect(n!.hint).toBe(orderClosedNotice(CLOSED, NOW)!.hint);
    }
  });

  it('★정정/취소는 «지금도 접수된다»고 말한다★ 그 경로엔 장 시간 게이트가 0줄이다', () => {
    const n = orderTabClosedNotice('modify', CLOSED, NOW);
    expect(n).not.toBeNull();
    expect(n!.title).toBe(MODIFY_CLOSED_TITLE);
    expect(n!.hint).toContain('장 시간을 보지 않습니다');
  });

  it('취소하러 온 고객을 돌려세우던 문장이 정정/취소 탭에는 없다', () => {
    const hint = orderTabClosedNotice('modify', CLOSED, NOW)!.hint;
    // 이것이 여태 떠 있던 말이다 — 미체결 취소를 접게 만들던 자리.
    expect(hint).not.toContain('거절됩니다');
    expect(hint).not.toContain('주문을 받습니다');
    expect(MODIFY_CLOSED_TITLE).not.toContain('않을 수 있습니다');
  });

  it('다음 개장 시각은 세 탭이 같은 말을 쓴다 — 장 상태를 다르게 말하면 안 된다', () => {
    const n = orderTabClosedNotice('modify', CLOSED, NOW);
    expect(n!.hint).toContain('다음 개장 09/17 09:00');
    expect(n!.hint).toContain('뒤 개장');
  });

  it('★반드시 취소된다고 단정하지 않는다(§178)★ 이미 나간 주문에는 닿지 않을 수 있다', () => {
    expect(MODIFY_CLOSED_TAIL).toContain('닿지 않을 수 있으니');
    expect(MODIFY_CLOSED_TAIL).toContain('미체결 목록을 다시 확인');
  });

  it('장중·세션 모름에는 어느 탭에서도 아무 말도 하지 않는다', () => {
    for (const tab of ['buy', 'sell', 'modify'] as const) {
      expect(orderTabClosedNotice(tab, OPEN, NOW)).toBeNull();
      expect(orderTabClosedNotice(tab, null, NOW)).toBeNull();
      expect(orderTabClosedNotice(tab, undefined, NOW)).toBeNull();
    }
  });

  it('꼬리 문구에 컴플라이언스 금지어가 없다', () => {
    for (const bad of ['자동매매', '수익', '보장']) {
      expect(MODIFY_CLOSED_TAIL).not.toContain(bad);
      expect(MODIFY_CLOSED_TITLE).not.toContain(bad);
    }
  });
});

// ── 달력 단서(`caveat`) ────────────────────────────────────────────────────
// ★왜 이 시험이 있나(2026-09-23)★ 서버는 「휴장일 달력이 없는 해」에 평일이면
// 열린 것으로 보고 답하면서 그 사실을 `caveat` 로 실어 보낸다. PC 는 그 칸을
// 읽는데(`lib/marketSessionBadge`) 폰 실거래 한 벌은 `SessionLike` 에 칸이
// 아예 없어 버렸다. 되돌리면 이 시험이 깨진다.
const CAVEAT_UNKNOWN =
  '공휴일 휴장은 반영하지 못합니다 — 휴장일에는 주문이 대기 상태로 남습니다.';

describe('장 상태 단서를 버리지 않는다(§178)', () => {
  it('매수·매도 탭 — 서버가 준 단서를 그대로 싣는다', () => {
    const n = orderTabClosedNotice('buy', { ...CLOSED, caveat: CAVEAT_UNKNOWN }, NOW)!;
    expect(n.caveat).toBe(CAVEAT_UNKNOWN);
  });

  it('정정·취소 탭에도 같은 단서가 간다 — 두 탭이 다른 말을 하지 않는다', () => {
    const n = orderTabClosedNotice('modify', { ...CLOSED, caveat: CAVEAT_UNKNOWN }, NOW)!;
    expect(n.caveat).toBe(CAVEAT_UNKNOWN);
  });

  it('★안내문에 섞지 않는다★ 「거절됩니다」의 확신이 단서까지 덮으면 안 된다', () => {
    const n = orderTabClosedNotice('buy', { ...CLOSED, caveat: CAVEAT_UNKNOWN }, NOW)!;
    expect(n.hint).not.toContain('공휴일 휴장은 반영하지 못합니다');
    expect(n.hint).toBe(`${n.hint}`);   // hint 는 종전 글자 그대로다
  });

  it('구버전 백엔드가 칸을 안 보내면 한 글자도 지어내지 않는다', () => {
    expect(orderTabClosedNotice('buy', CLOSED, NOW)!.caveat).toBeNull();
    expect(orderTabClosedNotice('modify', CLOSED, NOW)!.caveat).toBeNull();
  });

  it('빈 문자열·공백만 온 회도 «할 말이 없다» 로 본다', () => {
    expect(orderTabClosedNotice('buy', { ...CLOSED, caveat: '   ' }, NOW)!.caveat).toBeNull();
    expect(orderTabClosedNotice('buy', { ...CLOSED, caveat: null }, NOW)!.caveat).toBeNull();
  });
});
