import { describe, it, expect } from 'vitest';
import {
  sessionMarketFor,
  closedPriceBadgeLabel,
  closedSessionBadgeLabel,
  closedOrderbookNotice,
  sessionCaveatNote,
  type SessionLike,
} from './marketSessionView';

const CLOSED: SessionLike = {
  is_open: false,
  label: '장 마감 (다음 개장 09/17 09:00)',
  next_open: '2026-09-17T09:00:00+09:00',
};
const OPEN: SessionLike = { is_open: true, label: '정규장', next_open: null };
const NOW = new Date('2026-09-16T19:45:00+09:00');   // 실측한 그 시각

describe('sessionMarketFor — 물어볼 자산군만 물어본다', () => {
  it('국내주식·해외주식은 백엔드 키로 바꾼다', () => {
    expect(sessionMarketFor('stock')).toBe('kr_stock');
    expect(sessionMarketFor('us_stock')).toBe('us_stock');
  });
  it('★24시간 자산군은 묻지 않는다★ 주식 휴장을 받아 코인에 「장 마감」이라 적으면 안 된다', () => {
    for (const ac of ['crypto', 'spot', 'futures']) expect(sessionMarketFor(ac)).toBeNull();
  });
  it('모르는 값을 kr_stock 으로 조용히 바꾸지 않는다', () => {
    for (const ac of ['', null, undefined, 'kr_futures', 'nonsense']) {
      expect(sessionMarketFor(ac as any)).toBeNull();
    }
  });
});

describe('closedPriceBadgeLabel — 마감 뒤에 초록 「실시세」를 달지 않는다', () => {
  it('마감이면 기준 시각을 말한다', () => {
    expect(closedPriceBadgeLabel(CLOSED, '10:45:26')).toBe('장 마감 · 10:45:26 기준');
  });
  it('★「종가」라고 단정하지 않는다★ 백엔드 판정은 정규장만 본다(시간외 체결가)', () => {
    expect(closedPriceBadgeLabel(CLOSED, '10:45:26')).not.toContain('종가');
  });
  it('장중이거나 세션을 모르면 null — 종전 배지 그대로', () => {
    expect(closedPriceBadgeLabel(OPEN, '10:45:26')).toBeNull();
    expect(closedPriceBadgeLabel(null, '10:45:26')).toBeNull();
    expect(closedPriceBadgeLabel(undefined, '10:45:26')).toBeNull();
  });
});

describe('closedSessionBadgeLabel — 언제 다시 열리는지', () => {
  it('백엔드 라벨에 남은 시간을 덧붙인다', () => {
    expect(closedSessionBadgeLabel(CLOSED, NOW)).toBe(
      '장 마감 (다음 개장 09/17 09:00) · 13시간 15분 뒤 개장',
    );
  });
  it('★남은 시간을 지어내지 않는다★ next_open 이 없거나 이미 지났으면 라벨만', () => {
    expect(closedSessionBadgeLabel({ ...CLOSED, next_open: null }, NOW)).toBe(CLOSED.label);
    expect(closedSessionBadgeLabel(CLOSED, new Date('2026-09-17T10:00:00+09:00'))).toBe(CLOSED.label);
  });
  it('장중·미상이면 아무것도 그리지 않는다', () => {
    expect(closedSessionBadgeLabel(OPEN, NOW)).toBeNull();
    expect(closedSessionBadgeLabel(null, NOW)).toBeNull();
  });
});

describe('closedOrderbookNotice — 풀리지 않을 것을 당기게 하지 않는다', () => {
  const REASON = '거래소 호가가 비어 있습니다. 현재가는 실시세로 표시 중입니다.';

  it('마감이면 제목이 사유를 말한다', () => {
    const n = closedOrderbookNotice(CLOSED, REASON, NOW)!;
    expect(n.title).toBe('장 마감 — 호가 없음');
  });
  it('★백엔드가 준 사유를 버리지 않는다★ 원인을 「장 마감」으로 단정하지 않기 위해서다', () => {
    const n = closedOrderbookNotice(CLOSED, REASON, NOW)!;
    expect(n.hint.startsWith(REASON)).toBe(true);
    expect(n.hint).toContain('다음 개장 09/17 09:00');
    expect(n.hint).toContain('13시간 15분 뒤 개장');
  });
  it('사유가 비어 있어도 장 상태는 말한다', () => {
    expect(closedOrderbookNotice(CLOSED, '   ', NOW)!.hint).toBe(
      '장 마감 (다음 개장 09/17 09:00) · 13시간 15분 뒤 개장.',
    );
  });
  it('★개장하면 호가가 온다고 약속하지 않는다★ 국내주식은 장중에도 소스가 없을 수 있다', () => {
    const n = closedOrderbookNotice(CLOSED, REASON, NOW)!;
    expect(n.hint).not.toContain('들어옵니다');
    expect(n.hint).not.toContain('정상');
  });
  it('장중이거나 세션을 모르면 null — 종전 빈상태(+재시도) 그대로', () => {
    expect(closedOrderbookNotice(OPEN, REASON, NOW)).toBeNull();
    expect(closedOrderbookNotice(null, REASON, NOW)).toBeNull();
  });
});

// ── sessionCaveatNote ──────────────────────────────────────────────────────
// 서버(`services/market_hours._caveat`)가 달력의 한계를 문장으로 실어 보낸다.
// 이 함수는 **옮겨 적기만** 한다 — 폰이 따로 지으면 PC 와 두 말이 된다.
describe('sessionCaveatNote — 서버가 붙인 단서를 그대로 꺼낸다', () => {
  const NOTE = '휴장일 달력이 반영되어 있습니다 — 이후 새로 지정되는 임시공휴일은 반영되지 않을 수 있습니다.';

  it('있으면 그대로 — 한 글자도 고치지 않는다', () => {
    expect(sessionCaveatNote({ ...CLOSED, caveat: NOTE })).toBe(NOTE);
    expect(sessionCaveatNote({ ...OPEN, caveat: NOTE })).toBe(NOTE);
  });

  it('앞뒤 공백만 턴다', () => {
    expect(sessionCaveatNote({ ...CLOSED, caveat: `  ${NOTE}  ` })).toBe(NOTE);
  });

  it('없으면 null — 모르는 것을 지어내지 않는다(§178)', () => {
    expect(sessionCaveatNote(CLOSED)).toBeNull();
    expect(sessionCaveatNote({ ...CLOSED, caveat: '' })).toBeNull();
    expect(sessionCaveatNote({ ...CLOSED, caveat: '   ' })).toBeNull();
    expect(sessionCaveatNote({ ...CLOSED, caveat: null })).toBeNull();
    expect(sessionCaveatNote(null)).toBeNull();
    expect(sessionCaveatNote(undefined)).toBeNull();
  });
});
