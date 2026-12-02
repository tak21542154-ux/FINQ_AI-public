import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  auditSummaryState,
  auditQueryKey,
  auditStaleDecision,
  isFailedAuditResult,
  nextAuditLimit,
  AUDIT_LIMIT_STEPS,
  AUDIT_STALE_TAIL,
} from './auditSummaryState';

const rec = (action: string, result?: string) => ({ action, result });

describe('isFailedAuditResult', () => {
  it('FAILED·ERROR 로 시작하면 실패다', () => {
    expect(isFailedAuditResult('FAILED reason=insufficient_balance')).toBe(true);
    expect(isFailedAuditResult('ERROR timeout')).toBe(true);
  });
  it('성공·빈값은 실패가 아니다', () => {
    expect(isFailedAuditResult('SUCCESS order_id=0000123456')).toBe(false);
    expect(isFailedAuditResult('')).toBe(false);
    expect(isFailedAuditResult(null)).toBe(false);
    expect(isFailedAuditResult(undefined)).toBe(false);
  });
});

describe('nextAuditLimit', () => {
  it('다음 단계로 올린다', () => {
    expect(nextAuditLimit(200)).toBe(500);
    expect(nextAuditLimit(500)).toBe(1000);
  });
  it('라우트 상한(1000)에서는 더 올리지 않는다', () => {
    expect(nextAuditLimit(1000)).toBeNull();
    expect(AUDIT_LIMIT_STEPS[AUDIT_LIMIT_STEPS.length - 1]).toBe(1000);
  });
});

describe('auditSummaryState — §178 조회 실패', () => {
  it('실패하면 네 칸 모두 0 이 아니라 — 다', () => {
    const s = auditSummaryState({ loadError: true, items: [], limit: 200 });
    expect(s.kind).toBe('unknown');
    expect(s.cells.map((c) => c.value)).toEqual(['—', '—', '—', '—']);
  });

  it('실패 사유가 0 건이라는 뜻이 아님을 밝힌다', () => {
    const s = auditSummaryState({ loadError: true, items: [], limit: 200 });
    if (s.kind !== 'unknown') throw new Error('unknown 이어야 한다');
    expect(s.reason).toContain('0 건이라는 뜻이 아닙니다');
  });

  it('손에 든 기록이 있어도 조회가 실패했으면 그 수를 사실로 찍지 않는다', () => {
    // 폴링 중 한 번 끊긴 경우 — 화면에 남은 목록의 수는 지금 계좌 사실이 아니다.
    const s = auditSummaryState({
      loadError: true,
      items: [rec('BUY', 'SUCCESS'), rec('SELL', 'FAILED x')],
      limit: 200,
    });
    expect(s.kind).toBe('unknown');
    expect(s.cells.every((c) => c.value === '—')).toBe(true);
  });
});

describe('auditSummaryState — 정상 집계', () => {
  const items = [
    rec('BUY', 'SUCCESS order_id=1'),
    rec('BUY', 'FAILED reason=insufficient_balance'),
    rec('SELL', 'SUCCESS order_id=2'),
    rec('CANCEL', 'ERROR timeout'),
  ];

  it('동작별·실패 건수를 센다', () => {
    const s = auditSummaryState({ loadError: false, items, limit: 200 });
    expect(s.kind).toBe('counts');
    expect(s.cells.map((c) => [c.key, c.value])).toEqual([
      ['total', '4'],
      ['buy', '2'],
      ['sell', '1'],
      ['failed', '2'],
    ]);
  });

  it('상한에 못 미치면 잘리지 않았다고 본다', () => {
    const s = auditSummaryState({ loadError: false, items, limit: 200 });
    if (s.kind !== 'counts') throw new Error('counts 여야 한다');
    expect(s.truncated).toBe(false);
    expect(s.note).toBeNull();
    expect(s.nextLimit).toBeNull();
  });

  it('한 건도 없으면 0 이다 — 이건 사실이라 0 으로 찍는다', () => {
    const s = auditSummaryState({ loadError: false, items: [], limit: 200 });
    expect(s.cells.map((c) => c.value)).toEqual(['0', '0', '0', '0']);
  });
});

describe('auditSummaryState — 말없는 잘림', () => {
  const many = (n: number) => Array.from({ length: n }, () => rec('BUY', 'SUCCESS'));

  it('받은 건수가 요청 상한과 같으면 네 칸 전부에 + 를 붙인다', () => {
    const s = auditSummaryState({ loadError: false, items: many(200), limit: 200 });
    if (s.kind !== 'counts') throw new Error('counts 여야 한다');
    expect(s.truncated).toBe(true);
    expect(s.cells[0].value).toBe('200+');
    expect(s.cells.every((c) => c.value.endsWith('+'))).toBe(true);
    expect(s.nextLimit).toBe(500);
    expect(s.note).toContain('더 있을 수 있');
  });

  it('라우트 상한까지 받았으면 더 올릴 곳이 없다고 말한다', () => {
    const s = auditSummaryState({ loadError: false, items: many(1000), limit: 1000 });
    if (s.kind !== 'counts') throw new Error('counts 여야 한다');
    expect(s.truncated).toBe(true);
    expect(s.nextLimit).toBeNull();
    expect(s.note).toContain('기간·동작을 좁혀');
  });

  it('상한 바로 아래는 잘리지 않았다', () => {
    const s = auditSummaryState({ loadError: false, items: many(199), limit: 200 });
    if (s.kind !== 'counts') throw new Error('counts 여야 한다');
    expect(s.truncated).toBe(false);
    expect(s.cells[0].value).toBe('199');
  });
});

/* ── 실패한 회에 이미 읽던 기록을 지우지 않는다 (조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽ⁿᵛ⁾) ───────────── */

describe('auditQueryKey — 이 목록이 답하는 질문', () => {
  it('기간·동작이 같으면 같은 질문이다', () => {
    expect(auditQueryKey({ days: 7, action: '' })).toBe(auditQueryKey({ days: 7, action: '' }));
    expect(auditQueryKey({ days: 7, action: 'BUY' })).toBe(auditQueryKey({ days: 7, action: 'BUY' }));
  });
  it('기간이나 동작이 바뀌면 다른 질문이다', () => {
    const base = auditQueryKey({ days: 7, action: '' });
    expect(auditQueryKey({ days: 1, action: '' })).not.toBe(base);
    expect(auditQueryKey({ days: 7, action: 'BUY' })).not.toBe(base);
    expect(auditQueryKey({ days: 7, action: 'SELL' })).not.toBe(auditQueryKey({ days: 7, action: 'BUY' }));
  });
});

describe('auditStaleDecision — 「더 보기」를 눌러서 전부 잃지 않는다', () => {
  const q = auditQueryKey({ days: 7, action: '' });

  it('같은 질문을 다시 물었다가 실패하면 앞 기록을 남기고 사유를 적는다', () => {
    const d = auditStaleDecision({
      failText: '인증이 만료되었습니다. 다시 로그인해 주세요.',
      loadedQuery: q, currentQuery: q, loadedCount: 200,
    });
    expect(d.keep).toBe(true);
    expect(d.note).toBe('인증이 만료되었습니다. 다시 로그인해 주세요. · 아래는 마지막으로 불러온 목록입니다.');
  });

  it('★첫 조회가 실패한 회는 종전대로 버린다★ — 남길 것이 없다', () => {
    const d = auditStaleDecision({
      failText: 'API Error: 500', loadedQuery: null, currentQuery: q, loadedCount: 0,
    });
    expect(d).toEqual({ keep: false, note: null });
  });

  it('★기간·동작 칩을 바꾼 회의 실패는 버린다★ — 다른 질문의 답을 붙여 두지 않는다(§178)', () => {
    const d = auditStaleDecision({
      failText: 'API Error: 500',
      loadedQuery: auditQueryKey({ days: 30, action: 'BUY' }),
      currentQuery: auditQueryKey({ days: 1, action: 'SELL' }),
      loadedCount: 200,
    });
    expect(d).toEqual({ keep: false, note: null });
  });

  it('앞 조회가 성공했지만 0건이었으면 남길 것이 없다', () => {
    expect(auditStaleDecision({
      failText: 'API Error: 500', loadedQuery: q, currentQuery: q, loadedCount: 0,
    })).toEqual({ keep: false, note: null });
  });

  it('사유를 모르는 회에도 꼬리만은 적는다 — 사유를 지어내지 않는다(§178)', () => {
    const d = auditStaleDecision({ failText: '   ', loadedQuery: q, currentQuery: q, loadedCount: 5 });
    expect(d.keep).toBe(true);
    expect(d.note).toBe(AUDIT_STALE_TAIL);
  });
});

describe('★남긴 회의 요약은 그때의 상한으로 센다 — `+` 가 사라지지 않는다★', () => {
  it('상한 200 으로 200건을 받아 둔 뒤 「더 보기」(500)가 실패해도 200+ 다', () => {
    const items = Array.from({ length: 200 }, () => rec('BUY', 'SUCCESS'));
    // 화면이 넘기는 것은 «마지막으로 성공한» 상한(200)이다.
    const kept = auditSummaryState({ loadError: false, items, limit: 200 });
    expect(kept.kind).toBe('counts');
    expect(kept.cells[0].value).toBe('200+');
    // 올렸다가 실패한 상한(500)으로 세면 `+` 가 사라져 「전부다」로 읽힌다 — 그 갈래를 못박는다.
    const wrong = auditSummaryState({ loadError: false, items, limit: 500 });
    expect(wrong.cells[0].value).toBe('200');
  });
});

describe('PC 와 한 벌 — 같은 사고를 기기마다 다르게 설명하지 않는다', () => {
  const pc = readFileSync(
    resolve(__dirname, '../../../alpha-desktop/src/lib/notificationsView.ts'),
    'utf8',
  );
  // ★한 덩이 literal 로 찾지 않는다(2026-09-27 · 조각 ᵍᵃᵗᵉ-ᵉⁿᵗʳʸ²⑱)★
  //   PC 는 그 꼬리를 `NOTIFICATION_STALE_TAIL` 한 벌로 **떼어 조립**한다
  //   (`notificationsView.ts:156`·`:164`). 그래서 `· <꼬리>` 를 한 덩이로 찾던 종전
  //   바늘은 그때부터 **글자는 갈라지지 않았는데도** 빨갰다. 모은 쪽이 옳으니 PC 를
  //   literal 로 되돌리지 말고, 재는 방법을 «선언 + 붙이는 꼴» 둘로 나눠 본다.
  it('꼬리 글자가 데스크톱 `NOTIFICATION_STALE_TAIL` 선언과 한 글자도 같다', () => {
    expect(pc).toContain(`export const NOTIFICATION_STALE_TAIL = '${AUDIT_STALE_TAIL}'`);
  });
  it('붙이는 꼴도 같다 — 사유 뒤에 ` · ` 로 잇는다(폰도 같은 꼴이다)', () => {
    expect(pc).toContain('`${input.error} · ${NOTIFICATION_STALE_TAIL}`');
    expect(auditStaleDecision({ failText: '조회 실패', loadedQuery: 'q', currentQuery: 'q', loadedCount: 1 }).note)
      .toBe(`조회 실패 · ${AUDIT_STALE_TAIL}`);
  });
});

describe('배선 — 화면이 이 판정을 실제로 쓴다', () => {
  const screen = readFileSync(resolve(__dirname, '../../app/my-audit.tsx'), 'utf8');
  it('실패 갈래가 `auditStaleDecision` 을 거친다', () => {
    expect(screen).toContain('auditStaleDecision({');
    expect(screen).toContain('loadedQuery: loadedQueryRef.current');
  });
  it('남긴 회에는 `setItems([])` 로 안 버린다', () => {
    expect(screen).toContain('if (!stale.keep) {');
  });
  it('요약은 마지막으로 성공한 상한으로 센다', () => {
    expect(screen).toContain('limit: loadedLimit');
  });
  it('남긴 회의 한 줄을 화면에 그린다', () => {
    expect(screen).toContain('{staleNote !== null &&');
  });
});
