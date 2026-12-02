/**
 * scheduledRowNxtNote — 이미 돌고 있는 예약 한 줄이 제 계좌의 증권사를 찾아
 * 「이 시간대가 통하는지」를 말하는지, 그리고 **모르는 것을 말하지 않는지**.
 *
 * 판정 자체(`nxtVenueNote`)는 `nxtVenueNote.test.ts` 가 이미 못박는다 —
 * 여기서는 **줄 → 계좌 잇기**와 §178 갈래만 센다. 사본을 만들지 않는다.
 */
import { describe, it, expect } from 'vitest';
import { scheduledRowNxtNote, scheduledRowNxtFailureRowIds, scheduledRowsNeedNxtMembers } from './scheduledRowNxtNote';

const label = (id: string) => (id === 'kiwoom' ? '키움증권' : id);
const INSTS = [
  { id: 7, broker_type: 'kiwoom' },
  { id: 9, broker_type: 'ls' },
];
const MEMBERS = ['ls', 'mirae'];   // kiwoom 은 목록에 없다

const base = {
  assetClass: 'stock',
  venue: 'auto' as string | null | undefined,
  instanceId: 7 as number | null | undefined,
  instances: INSTS,
  members: MEMBERS as ReadonlyArray<string> | null,
  label,
};

describe('scheduledRowNxtNote — 줄마다 제 계좌를 찾는다', () => {
  it('목록에 없는 증권사 + auto 면 경고하고, 이름표를 쓴다', () => {
    const n = scheduledRowNxtNote(base);
    expect(n?.tone).toBe('warn');
    expect(n?.text).toContain('키움증권');
    expect(n?.text).toContain('15:30');
    expect(n?.text).toContain('3회 연속');
    expect(n?.text).toContain('KRX');
  });

  it('회원 증권사 + nxt 면 확인해 준다', () => {
    const n = scheduledRowNxtNote({ ...base, instanceId: 9, venue: 'nxt' });
    expect(n?.tone).toBe('ok');
  });

  it('회원 증권사 + auto 면 아무 말도 하지 않는다 — 아무 일도 없다', () => {
    expect(scheduledRowNxtNote({ ...base, instanceId: 9, venue: 'auto' })).toBeNull();
  });

  it('krx 전략은 15:30 이후 접수 자체가 없어 안 적는다', () => {
    expect(scheduledRowNxtNote({ ...base, venue: 'krx' })).toBeNull();
  });

  it('빈 값·null 은 auto 로 읽는다 — 백엔드 기본값과 같은 규칙', () => {
    expect(scheduledRowNxtNote({ ...base, venue: '' })?.tone).toBe('warn');
    expect(scheduledRowNxtNote({ ...base, venue: null })?.tone).toBe('warn');
  });

  it('★구버전 서버(venue 필드 없음)면 한 글자도 안 적는다★', () => {
    expect(scheduledRowNxtNote({ ...base, venue: undefined })).toBeNull();
  });

  it('표에 없는 venue 값이면 시간대를 모르므로 안 적는다', () => {
    expect(scheduledRowNxtNote({ ...base, venue: 'nasdaq' })).toBeNull();
  });

  it('★회원 목록을 못 받았으면(null) 안 적는다 — []와 갈린다★', () => {
    expect(scheduledRowNxtNote({ ...base, members: null })).toBeNull();
    // []는 「회원이 한 곳도 없다」 — 목록을 받은 것이므로 경고가 붙는다
    expect(scheduledRowNxtNote({ ...base, members: [] })?.tone).toBe('warn');
  });

  it('★어느 계좌인지 모르면 단정하지 않는다★', () => {
    expect(scheduledRowNxtNote({ ...base, instanceId: 999 })).toBeNull();
    expect(scheduledRowNxtNote({ ...base, instanceId: null })).toBeNull();
    expect(scheduledRowNxtNote({ ...base, instances: null })).toBeNull();
  });

  it('국내주식이 아니면 KRX·NXT 시간표를 쓰지 않는다', () => {
    expect(scheduledRowNxtNote({ ...base, assetClass: 'crypto' })).toBeNull();
    expect(scheduledRowNxtNote({ ...base, assetClass: 'us_stock' })).toBeNull();
  });

  it('모의계좌(mock)는 실주문이 없어 안 적는다', () => {
    const insts = [{ id: 7, broker_type: 'mock' }];
    expect(scheduledRowNxtNote({ ...base, instances: insts })).toBeNull();
  });
});

describe('scheduledRowsNeedNxtMembers — 안 물어보는 갈래', () => {
  it('국내주식 줄이 하나도 없으면 조회하지 않는다', () => {
    expect(scheduledRowsNeedNxtMembers([{ asset_class: 'crypto' }, { asset_class: 'us_stock' }])).toBe(false);
    expect(scheduledRowsNeedNxtMembers([])).toBe(false);
    expect(scheduledRowsNeedNxtMembers(null)).toBe(false);
  });
  it('한 줄이라도 국내주식이면 조회한다', () => {
    expect(scheduledRowsNeedNxtMembers([{ asset_class: 'crypto' }, { asset_class: 'stock' }])).toBe(true);
  });
});

/**
 * 회원 목록 조회가 **실패로 끝난** 회 (BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ ⑴ᵛ · 2026-09-26)
 *
 * 종전에는 이 화면이 `.catch(() => {})` 라 실패를 통째로 버렸고, 재시도가 없어
 * 그 침묵이 화면을 떠날 때까지 이어졌다. 그동안 `auto`(SOR) 전략은 20:00 까지
 * 주문을 낸다. PC 형제(`alpha-desktop/src/lib/scheduledRowNxtNote.test.ts`)와
 * 같은 갈래를 센다.
 */
describe('scheduledRowNxtFailureRowIds — 실패 고지를 세울 줄을 고른다', () => {
  const ROW = (id: number, instanceId: number, extra: Record<string, unknown> = {}) => ({
    id, instance_id: instanceId, asset_class: 'stock', venue: 'auto', ...extra,
  });

  it('★안 넘기면 종전과 한 칸도 다르지 않다★ — membersFailed:false 면 빈 집합', () => {
    const picked = scheduledRowNxtFailureRowIds({
      rows: [ROW(1, 7), ROW(2, 7)], instances: INSTS, label, membersFailed: false,
    });
    expect(picked.size).toBe(0);
  });

  it('★같은 계좌의 줄이 여럿이면 첫 줄에만 선다★ — 같은 붉은 상자가 N개 서지 않는다', () => {
    const picked = scheduledRowNxtFailureRowIds({
      rows: [ROW(1, 7), ROW(2, 7), ROW(3, 7)], instances: INSTS, label, membersFailed: true,
    });
    expect([...picked]).toEqual([1]);
  });

  it('★증권사가 여럿이면 증권사마다 한 번씩 선다★ — 어느 계좌인지 뭉개지 않는다', () => {
    const picked = scheduledRowNxtFailureRowIds({
      rows: [ROW(1, 7), ROW(2, 9), ROW(3, 7), ROW(4, 9)], instances: INSTS, label, membersFailed: true,
    });
    expect([...picked].sort()).toEqual([1, 2]);
  });

  it('경고가 설 수 없는 줄은 안 센다 — 코인·krx·구버전 서버·모르는 계좌', () => {
    const picked = scheduledRowNxtFailureRowIds({
      rows: [
        ROW(1, 7, { asset_class: 'crypto' }),
        ROW(2, 7, { venue: 'krx' }),
        ROW(3, 7, { venue: undefined }),
        ROW(4, 999),
      ],
      instances: INSTS,
      label,
      membersFailed: true,
    });
    expect(picked.size).toBe(0);
  });

  it('★붙을 수 없는 계좌(⛔ 줄)에는 겹쳐 적지 않는다★ — 주문이 한 건도 안 나간다', () => {
    const picked = scheduledRowNxtFailureRowIds({
      rows: [ROW(1, 11)], instances: [{ id: 11, broker_type: 'yuanta' }], label, membersFailed: true,
    });
    expect(picked.size).toBe(0);
  });

  it('뽑힌 줄은 실제로 「확인하지 못했습니다」 를 낸다 — 회원 여부는 단정하지 않는다', () => {
    const picked = scheduledRowNxtFailureRowIds({
      rows: [ROW(1, 7)], instances: INSTS, label, membersFailed: true,
    });
    expect(picked.has(1)).toBe(true);
    const n = scheduledRowNxtNote({ ...base, members: null, membersFailed: true });
    expect(n?.tone).toBe('warn');
    expect(n?.text).toContain('확인하지 못했습니다');
    // ★고르개 칩에 실제로 그려지는 글자다★ 폰은 「KRX」 · PC 는 「한국거래소(KRX)」 —
    //   `ᵈʳᵛ-n` 규약대로 각자 제 화면의 이름을 가리킨다(`scheduledVenue.ts` 머리말).
    expect(n?.text).toContain('「KRX」');
    expect(n?.text).not.toContain('목록에 없습니다');
  });

  it('★뽑히지 않은 줄은 종전 그대로 침묵이다★', () => {
    expect(scheduledRowNxtNote({ ...base, members: null })).toBeNull();
  });
});
