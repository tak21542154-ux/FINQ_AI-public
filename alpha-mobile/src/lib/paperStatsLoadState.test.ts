import { describe, it, expect } from 'vitest';
import { paperStatsLoadState, settle, type Settled } from './paperStatsLoadState';

const ok = <T,>(data: T): Settled<T> => ({ data, err: null });
const fail = <T,>(err: unknown = new Error('500')): Settled<T> => ({ data: null, err });

type Stats = { lifetime: { ticks: number } };
type Acc = { pairs_count: number };

const STATS: Stats = { lifetime: { ticks: 120 } };
const ACC: Acc = { pairs_count: 7 };

describe('paperStatsLoadState', () => {
  it('둘 다 성공이면 사유 상자를 내지 않는다', () => {
    const s = paperStatsLoadState<Stats, Acc>({ stats: ok(STATS), accuracy: ok(ACC) });
    expect(s.stats).toEqual(STATS);
    expect(s.accuracy).toEqual(ACC);
    expect(s.allFailed).toBe(false);
    expect(s.partial).toBe(false);
    expect(s.errorTitle).toBeNull();
    expect(s.errorDesc).toBeNull();
  });

  it('★정확도만 실패해도 이미 받은 누적 통계를 버리지 않는다★ (이 조각이 고친 것)', () => {
    const s = paperStatsLoadState<Stats, Acc>({ stats: ok(STATS), accuracy: fail() });
    expect(s.stats).toEqual(STATS); // 예전에는 여기가 null 이었다
    expect(s.accuracy).toBeNull();
    expect(s.allFailed).toBe(false);
    expect(s.partial).toBe(true);
    expect(s.errorTitle).toContain('신호 정확도');
    expect(s.errorDesc).toContain('0 이거나 기록이 없다는 뜻이 아닙니다');
  });

  it('반대 방향 — 통계만 실패하면 받은 정확도는 남는다', () => {
    const s = paperStatsLoadState<Stats, Acc>({ stats: fail(), accuracy: ok(ACC) });
    expect(s.stats).toBeNull();
    expect(s.accuracy).toEqual(ACC);
    expect(s.partial).toBe(true);
    expect(s.errorTitle).toContain('누적 통계');
  });

  it('둘 다 실패면 사유를 내고 예시 성과로 대체하지 않는다 (§178)', () => {
    const s = paperStatsLoadState<Stats, Acc>({ stats: fail(), accuracy: fail() });
    expect(s.stats).toBeNull();
    expect(s.accuracy).toBeNull();
    expect(s.allFailed).toBe(true);
    expect(s.partial).toBe(false);
    expect(s.errorDesc).toContain('예시 성과로 대체하지 않습니다');
  });

  // ── 조각 ᵈʳᵛ-h¹ · 못 받은 까닭을 버리지 않는다(§178) ──────────────────────────
  it('★둘 다 실패해도 서버가 답한 사유를 그대로 싣는다★ (이 조각이 고친 것)', () => {
    const boom = new Error('API Error: 500 — 통계 집계에 실패했습니다');
    const s = paperStatsLoadState<Stats, Acc>({ stats: fail(boom), accuracy: fail(boom) });
    expect(s.allFailed).toBe(true);
    expect(s.errorDesc).toContain('통계 집계에 실패했습니다');
    // ★원인을 고르지 않는다★ 예전에는 서버가 500 으로 답한 회에도 이 문장이 붙어
    // 고객이 멀쩡한 와이파이만 붙잡았다.
    expect(s.errorDesc).not.toContain('네트워크·서버 상태를 확인');
  });

  it('까닭이 서로 다르면 어느 쪽이 무엇으로 실패했는지 이름으로 가른다', () => {
    const s = paperStatsLoadState<Stats, Acc>({
      stats: fail(new Error('API Error: 500 — 집계 실패')),
      accuracy: fail(new Error('API Error: 503 — 준비 중')),
    });
    expect(s.errorDesc).toContain('누적 통계: ');
    expect(s.errorDesc).toContain('신호 정확도: ');
  });

  it('사유를 못 얻으면 사유 자리를 통째로 뺀다 — 지어내지 않는다(§178)', () => {
    // 사유를 못 캐는 실패값(메시지가 없다). `null` 은 못 쓴다 — `err === null` 은 성공이다.
    const s = paperStatsLoadState<Stats, Acc>({ stats: fail({}), accuracy: fail({}) });
    expect(s.errorDesc).toBe(
      '누적 통계와 신호 정확도를 모두 받지 못했습니다. ' +
        '당겨서 새로고침해 주세요. 예시 성과로 대체하지 않습니다.',
    );
  });

  it('한쪽만 실패한 회에도 그쪽 사유를 싣는다', () => {
    const s = paperStatsLoadState<Stats, Acc>({
      stats: ok(STATS),
      accuracy: fail(new Error('API Error: 500 — 정확도 분석 실패')),
    });
    expect(s.partial).toBe(true);
    expect(s.errorDesc).toContain('정확도 분석 실패');
    expect(s.errorDesc).toContain('0 이거나 기록이 없다는 뜻이 아닙니다');
  });

  it('빈 결과(0건)는 실패가 아니다 — 성공으로 그린다', () => {
    // 서버가 '아직 누적 없음' 을 정상 응답으로 준 경우.
    const s = paperStatsLoadState<Stats, Acc>({
      stats: ok({ lifetime: { ticks: 0 } }),
      accuracy: ok({ pairs_count: 0 }),
    });
    expect(s.allFailed).toBe(false);
    expect(s.partial).toBe(false);
    expect(s.errorTitle).toBeNull();
    expect(s.stats).toEqual({ lifetime: { ticks: 0 } });
  });
});

describe('settle', () => {
  it('성공은 err=null 로 담는다', async () => {
    await expect(settle(Promise.resolve(STATS))).resolves.toEqual({ data: STATS, err: null });
  });

  it('실패해도 reject 하지 않고 err 를 값으로 담는다', async () => {
    const boom = new Error('boom');
    const r = await settle(Promise.reject(boom));
    expect(r.data).toBeNull();
    expect(r.err).toBe(boom);
  });
});
