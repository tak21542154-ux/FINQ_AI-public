import { describe, it, expect } from 'vitest';
import {
  aiResearchLoadState,
  settle,
  EXPERIMENTS_EMPTY_NO_REASON_DESC,
  type Settled,
} from './aiResearchLoadState';

const ok = <T,>(data: T): Settled<T> => ({ data, err: null });
const fail = <T,>(err: unknown = new Error('500')): Settled<T> => ({ data: null, err });

type Best = { champion: { branch: string; score: number } };
type Exp = { branch: string; score: number };

const BEST: Best = { champion: { branch: 'kospi_v9', score: 3.21 } };
const EXPS = { items: [{ branch: 'kospi_v9', score: 3.21 }] as Exp[] };

describe('aiResearchLoadState', () => {
  it('둘 다 성공이면 사유 상자를 내지 않는다', () => {
    const s = aiResearchLoadState<Best, Exp>({ best: ok(BEST), experiments: ok(EXPS) });
    expect(s.best).toEqual(BEST);
    expect(s.experiments).toEqual(EXPS.items);
    expect(s.allFailed).toBe(false);
    expect(s.partial).toBe(false);
    expect(s.bestFailed).toBe(false);
    expect(s.experimentsFailed).toBe(false);
    expect(s.errorTitle).toBeNull();
    expect(s.errorDesc).toBeNull();
  });

  it('★실험 이력만 실패해도 이미 받은 챔피언 전략을 버리지 않는다★ (이 조각이 고친 것)', () => {
    const s = aiResearchLoadState<Best, Exp>({ best: ok(BEST), experiments: fail() });
    expect(s.best).toEqual(BEST); // 예전에는 여기가 null 이었다
    expect(s.experiments).toBeNull();
    expect(s.allFailed).toBe(false);
    expect(s.partial).toBe(true);
    expect(s.experimentsFailed).toBe(true);
    expect(s.bestFailed).toBe(false);
    expect(s.errorTitle).toContain('실험 이력');
    expect(s.errorDesc).toContain('실험이 없다는 뜻이 아닙니다');
  });

  it('반대 방향 — 챔피언만 실패하면 받은 실험 이력은 남는다', () => {
    const s = aiResearchLoadState<Best, Exp>({ best: fail(), experiments: ok(EXPS) });
    expect(s.best).toBeNull();
    expect(s.experiments).toEqual(EXPS.items);
    expect(s.partial).toBe(true);
    expect(s.bestFailed).toBe(true);
    expect(s.experimentsFailed).toBe(false);
    expect(s.errorTitle).toContain('챔피언 전략');
  });

  it('둘 다 실패하면 그릴 것이 없다고 말한다 — 예시 성과로 대체하지 않는다', () => {
    const s = aiResearchLoadState<Best, Exp>({ best: fail(), experiments: fail() });
    expect(s.best).toBeNull();
    expect(s.experiments).toBeNull();
    expect(s.allFailed).toBe(true);
    expect(s.partial).toBe(false);
    expect(s.errorTitle).toBe('연구 결과를 불러오지 못했습니다');
    expect(s.errorDesc).toContain('예시 성과로 대체하지 않습니다');
  });

  it("★`null`(못 물어봄)과 `[]`(물어봤고 없다)를 가른다★", () => {
    const empty = aiResearchLoadState<Best, Exp>({ best: ok(BEST), experiments: ok({ items: [] }) });
    expect(empty.experiments).toEqual([]);
    expect(empty.experimentsFailed).toBe(false);
    expect(empty.errorTitle).toBeNull();

    const broken = aiResearchLoadState<Best, Exp>({ best: ok(BEST), experiments: fail() });
    expect(broken.experiments).toBeNull();
    expect(broken.experimentsFailed).toBe(true);
  });

  it('서버가 items 를 빼먹고 200 을 주면 빈 배열로 본다(못 물어봄이 아니다)', () => {
    const s = aiResearchLoadState<Best, Exp>({
      best: ok(BEST),
      experiments: ok({} as { items: Exp[] }),
    });
    expect(s.experiments).toEqual([]);
    expect(s.experimentsFailed).toBe(false);
  });

  it('사유는 서버가 준 메시지를 그대로 쓴다 — 지어내지 않는다', () => {
    const s = aiResearchLoadState<Best, Exp>({
      best: ok(BEST),
      experiments: fail(new Error('503 Service Unavailable')),
    });
    expect(s.errorDesc).toContain('503 Service Unavailable');

    const unknown = aiResearchLoadState<Best, Exp>({ best: fail({}), experiments: ok(EXPS) });
    expect(unknown.errorDesc).toContain('알 수 없는 오류');
  });

  it('settle 은 거절을 값으로 바꾼다 — Promise.all 처럼 한쪽이 전부를 끌고 내려가지 않는다', async () => {
    const [a, b] = await Promise.all([
      settle(Promise.resolve(BEST)),
      settle(Promise.reject(new Error('boom'))),
    ]);
    expect(a.err).toBeNull();
    expect(a.data).toEqual(BEST);
    expect(b.data).toBeNull();
    expect((b.err as Error).message).toBe('boom');
  });
});

// ── 조각 ㉠³ — 사유가 영어로 나가던 것 ────────────────────────────────
// `api/client.ts` 는 `API Error: <상태코드> — <사유>` 로 던지고, 서버까지 못 가면
// React Native 가 `Network request failed` 를 던진다. 그 값이 화면 문장 안에
// 괄호로 그대로 박혀 나갔다. 이제 `lib/apiErrorText` 를 거친다.
describe('aiResearchLoadState — 사유를 고객이 읽을 말로 (조각 ㉠³)', () => {
  it('서버에 닿지도 못한 실패를 영어로 싣지 않는다', () => {
    const s = aiResearchLoadState<Best, Exp>({
      best: fail(new Error('Network request failed')),
      experiments: fail(new Error('Network request failed')),
    });
    expect(s.errorDesc).toContain('서버에 연결하지 못했습니다');
    expect(s.errorDesc).not.toContain('Network request failed');
  });

  it('서버가 준 사유는 접두사만 걷어내고 그대로 싣는다', () => {
    const s = aiResearchLoadState<Best, Exp>({
      best: ok(BEST),
      experiments: fail(new Error('API Error: 500 — 실험 이력을 읽지 못했습니다')),
    });
    expect(s.errorDesc).toContain('실험 이력을 읽지 못했습니다');
    expect(s.errorDesc).not.toContain('API Error');
  });
});


// ── 실험 이력 «빈상태» 설명 줄 ───────────────────────────────────────────
// 화면(`app/ai-research.tsx`)이 이 줄을 손수 적어, 사유를 아는 회에도 늘
// 「네트워크·서버 상태를 확인한 뒤」였다 — 세션이 만료된 날 화면 **위** 사유 상자는
// 「다시 로그인해주세요」라고 하는데 바로 **아래** 빈상태는 공유기를 보라고 했다.
describe('aiResearchLoadState — 실험 이력 빈상태가 사유를 버리지 않는다', () => {
  it('실험 이력을 받은 회에는 빈상태 설명을 내지 않는다(정말 없는 것이다)', () => {
    const s = aiResearchLoadState<Best, Exp>({ best: ok(BEST), experiments: ok(EXPS) });
    expect(s.experimentsEmptyDesc).toBeNull();
  });

  it('★사유를 아는 회에는 그 사유를 말하고 네트워크를 단정하지 않는다★', () => {
    const s = aiResearchLoadState<Best, Exp>({
      best: ok(BEST),
      experiments: fail(new Error('API Error: 401 — 세션이 만료되었습니다. 다시 로그인해주세요.')),
    });
    expect(s.experimentsEmptyDesc).toContain('세션이 만료되었습니다');
    expect(s.experimentsEmptyDesc).not.toContain('네트워크·서버 상태를 확인');
    // §178 못박음과 다음에 할 일은 갈래와 무관하게 남는다.
    expect(s.experimentsEmptyDesc).toContain('예시 성과로 대체하지 않습니다');
    expect(s.experimentsEmptyDesc).toContain('당겨서 새로고침해 주세요');
  });

  it('둘 다 실패한 회도 사유를 싣는다 — 위 사유 상자와 같은 말이다', () => {
    const s = aiResearchLoadState<Best, Exp>({
      best: fail(new Error('Network request failed')),
      experiments: fail(new Error('Network request failed')),
    });
    expect(s.experimentsEmptyDesc).toContain('서버에 연결하지 못했습니다');
    expect(s.experimentsEmptyDesc).not.toContain('Network request failed');
  });

  it('사유를 한 마디도 못 얻으면 종전 문구 그대로다 — 그때는 이 말이 맞다', () => {
    const s = aiResearchLoadState<Best, Exp>({ best: ok(BEST), experiments: fail({}) });
    expect(s.experimentsEmptyDesc).toBe(EXPERIMENTS_EMPTY_NO_REASON_DESC);
    expect(EXPERIMENTS_EMPTY_NO_REASON_DESC).toBe(
      '네트워크·서버 상태를 확인한 뒤 당겨서 새로고침해 주세요. 실험이 없다는 뜻이 아니며, 예시 성과로 대체하지 않습니다.',
    );
  });
});
