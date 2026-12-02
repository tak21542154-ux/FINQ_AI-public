import { describe, it, expect } from 'vitest';
import { paperTradingLoadState, settle, type Settled } from './paperTradingLoadState';

const ok = <T,>(data: T): Settled<T> => ({ data, err: null });
const fail = <T,>(err: unknown = new Error('500')): Settled<T> => ({ data: null, err });

type Sum = { started: boolean; equity: number };
type Trade = { trade_id: string };
type Snap = { ts: number; equity: number };

const SUM: Sum = { started: true, equity: 10_240_000 };
const TRADES: Trade[] = [{ trade_id: 't1' }];
const EQUITY: Snap[] = [{ ts: 1, equity: 10_000_000 }];

const all = (s: Settled<Sum>, t: Settled<Trade[]>, e: Settled<Snap[]>) =>
  paperTradingLoadState<Sum, Trade, Snap>({ summary: s, trades: t, equity: e });

describe('paperTradingLoadState', () => {
  it('셋 다 성공이면 사유 상자를 내지 않는다', () => {
    const r = all(ok(SUM), ok(TRADES), ok(EQUITY));
    expect(r.summary).toEqual(SUM);
    expect(r.trades).toEqual(TRADES);
    expect(r.equity).toEqual(EQUITY);
    expect(r.allFailed).toBe(false);
    expect(r.partial).toBe(false);
    expect(r.errorTitle).toBeNull();
    expect(r.errorDesc).toBeNull();
  });

  it('★자산 추이만 실패해도 요약·거래 로그를 버리지 않는다★ (이 조각이 고친 것)', () => {
    const r = all(ok(SUM), ok(TRADES), fail());
    expect(r.summary).toEqual(SUM);
    expect(r.trades).toEqual(TRADES);
    expect(r.equity).toBeNull();
    expect(r.allFailed).toBe(false);
    expect(r.partial).toBe(true);
    expect(r.errorTitle).toContain('자산 추이');
    expect(r.errorTitle).not.toContain('거래 로그');
    expect(r.errorDesc).toContain('값이 0 이거나 기록이 없다는 뜻이 아닙니다');
  });

  it('요약만 실패해도 거래 로그·자산 추이는 그대로 남는다', () => {
    const r = all(fail(), ok(TRADES), ok(EQUITY));
    expect(r.summary).toBeNull();
    expect(r.trades).toEqual(TRADES);
    expect(r.equity).toEqual(EQUITY);
    expect(r.partial).toBe(true);
    expect(r.errorTitle).toContain('요약');
  });

  it('두 개가 실패해도 남은 하나는 그린다 — 사유가 둘을 모두 이름으로 말한다', () => {
    const r = all(ok(SUM), fail(), fail());
    expect(r.summary).toEqual(SUM);
    expect(r.trades).toBeNull();
    expect(r.equity).toBeNull();
    expect(r.allFailed).toBe(false);
    expect(r.partial).toBe(true);
    expect(r.errorTitle).toContain('거래 로그');
    expect(r.errorTitle).toContain('자산 추이');
  });

  it('셋 다 실패면 종전대로 화면 전체를 실패로 알린다 — 예시 성과로 대체하지 않는다', () => {
    const r = all(fail(), fail(), fail());
    expect(r.allFailed).toBe(true);
    expect(r.partial).toBe(false);
    expect(r.summary).toBeNull();
    expect(r.trades).toBeNull();
    expect(r.equity).toBeNull();
    expect(r.errorTitle).toBe('모의투자 정보를 가져오지 못했습니다');
    expect(r.errorDesc).toContain('예시 성과로 대체하지 않습니다');
  });

  it("★빈 결과(0건)를 실패로 만들지 않는다★ `[]` 는 '없음', `null` 은 '못 물어봄'", () => {
    const r = all(ok({ started: false, equity: 10_000_000 }), ok([]), ok([]));
    expect(r.trades).toEqual([]);
    expect(r.equity).toEqual([]);
    expect(r.allFailed).toBe(false);
    expect(r.partial).toBe(false);
    expect(r.errorTitle).toBeNull();
  });

  /* ── 못 받은 «까닭» 을 버리지 않는다 (조각 ᵈʳᵛ-h) ──────────────────────── */

  it('★셋 다 실패한 회에 원인을 단정하지 않는다★ 서버가 답한 사유를 그대로 싣는다', () => {
    const r = all(
      fail(new Error('API Error: 500 — 모의투자 엔진이 아직 초기화되지 않았습니다')),
      fail(new Error('API Error: 500 — 모의투자 엔진이 아직 초기화되지 않았습니다')),
      fail(new Error('API Error: 500 — 모의투자 엔진이 아직 초기화되지 않았습니다')),
    );
    expect(r.allFailed).toBe(true);
    expect(r.errorDesc).toContain('모의투자 엔진이 아직 초기화되지 않았습니다');
    // ★고객 인터넷 탓으로 단정하던 문장이 사라졌다★
    expect(r.errorDesc).not.toContain('네트워크·서버 상태를 확인');
    expect(r.errorDesc).toContain('예시 성과로 대체하지 않습니다');
  });

  it('절전에서 깨어나는 중이면 그 사실을 말한다 — 여태 알고도 안 알려 줬다', () => {
    const woke = new Error(
      '서버가 응답하지 않습니다 (110초 대기). 서버가 절전에서 깨어나는 중일 수 있습니다 — 잠시 후 다시 시도해 주세요.',
    );
    const r = all(fail(woke), fail(woke), fail(woke));
    expect(r.errorDesc).toContain('절전에서 깨어나는 중');
  });

  it('닿지 못한 회는 한국어 한 벌로 말한다 — 영어를 그대로 싣지 않는다', () => {
    const net = new Error('Network request failed');
    const r = all(fail(net), fail(net), fail(net));
    expect(r.errorDesc).not.toContain('Network request failed');
    expect(r.errorDesc).toContain('서버에 연결하지 못했습니다');
  });

  it('일부만 실패해도 그 까닭을 싣는다 — 앞뒤 문장은 그대로다', () => {
    const r = all(ok(SUM), ok(TRADES), fail(new Error('API Error: 503 — 점검 중입니다')));
    expect(r.partial).toBe(true);
    expect(r.errorDesc).toContain('점검 중입니다');
    expect(r.errorDesc).toContain('값이 0 이거나 기록이 없다는 뜻이 아닙니다');
    expect(r.errorDesc).toContain('화면을 아래로 당기면 다시 시도합니다');
  });

  it('까닭이 서로 다르면 어느 조회의 까닭인지 이름으로 가른다', () => {
    const r = all(
      ok(SUM),
      fail(new Error('API Error: 503 — 점검 중입니다')),
      fail(new Error('Network request failed')),
    );
    expect(r.errorDesc).toContain('거래 로그: 점검 중입니다');
    expect(r.errorDesc).toContain('자산 추이: 서버에 연결하지 못했습니다');
  });

  it('★까닭이 없으면 지어내지 않는다★ 사유 자리를 통째로 뺀다 (§178)', () => {
    const r = all(fail({}), fail({}), fail({}));
    expect(r.allFailed).toBe(true);
    expect(r.errorDesc).toBe('요약·거래 로그·자산 추이를 모두 받지 못했습니다. 예시 성과로 대체하지 않습니다.');
  });

  it('settle 은 실패를 값으로 바꾼다 — 던지지 않는다', async () => {
    const e = new Error('boom');
    await expect(settle(Promise.resolve(1))).resolves.toEqual({ data: 1, err: null });
    await expect(settle(Promise.reject(e))).resolves.toEqual({ data: null, err: e });
  });
});
