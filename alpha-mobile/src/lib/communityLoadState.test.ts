import { describe, it, expect } from 'vitest';
import { communityLoadState, settle, type Settled } from './communityLoadState';

const ok = <T,>(data: T): Settled<T> => ({ data, err: null });
const fail = <T,>(err: unknown = new Error('500')): Settled<T> => ({ data: null, err });

type Post = { id: number; title: string };
type Ai = { available: boolean; text: string };

const LIST = { posts: [{ id: 1, title: '삼성전자 어떻게 보시나요' }] as Post[] };
const AI: Ai = { available: true, text: '오늘 코스피는 보합권' };

describe('communityLoadState', () => {
  it('둘 다 성공이면 사유 상자를 내지 않는다', () => {
    const s = communityLoadState<Post, Ai>({ posts: ok(LIST), ai: ok(AI) });
    expect(s.posts).toEqual(LIST.posts);
    expect(s.ai).toEqual(AI);
    expect(s.postsFailed).toBe(false);
    expect(s.aiFailed).toBe(false);
    expect(s.showEmptyView).toBe(false);
    expect(s.errorTitle).toBeNull();
    expect(s.errorDesc).toBeNull();
  });

  it('★목록 조회가 실패하면 빈 상태 그림을 내지 않고 사유를 말한다★ (이 조각이 고친 것)', () => {
    const s = communityLoadState<Post, Ai>({ posts: fail(new Error('타임아웃')), ai: ok(AI) });
    expect(s.posts).toBeNull(); // 예전에는 여기가 [] 였고 화면은 '첫 글을 남겨보세요' 를 냈다
    expect(s.postsFailed).toBe(true);
    expect(s.showEmptyView).toBe(false);
    expect(s.errorTitle).toContain('불러오지 못했습니다');
    expect(s.errorDesc).toContain('글이 없다는 뜻이 아닙니다');
    expect(s.errorDesc).toContain('타임아웃'); // 서버가 준 사유를 그대로 쓴다
  });

  // ★원인을 단정하지 않는다★ (2026-09-20, 조각 ᵈʳᵛ-h³)
  // 종전 문장은 사유를 괄호에 이미 싣고도 뒤에 「네트워크·서버 상태를 확인한 뒤」 를
  // 붙였다 — 서버가 500 으로 답한 회에도 고객이 제 와이파이만 붙잡았다.
  it('★사유를 아는 회에 원인(네트워크·서버)을 고르지 않는다★', () => {
    const s = communityLoadState<Post, Ai>({
      posts: fail(new Error('API Error: 500 — 알 수 없는 오류')),
      ai: ok(AI),
    });
    expect(s.errorDesc).not.toContain('네트워크·서버 상태를 확인');
    // 할 일은 그대로 말한다 — 읽기 전용 조회라 다시 당겨도 중복이 없다.
    expect(s.errorDesc).toContain('당겨서 새로고침해 주세요.');
  });

  it('★목록이 실패해도 이미 받은 AI 시황은 버리지 않는다★', () => {
    const s = communityLoadState<Post, Ai>({ posts: fail(), ai: ok(AI) });
    expect(s.ai).toEqual(AI); // 예전에는 Promise.all 이 reject 해서 이것까지 사라졌다
    expect(s.aiFailed).toBe(false);
    expect(s.errorDesc).toContain('AI 시황은 정상적으로 받아');
  });

  it('정말 글이 없을 때만 빈 상태 그림을 낸다', () => {
    const s = communityLoadState<Post, Ai>({ posts: ok({ posts: [] }), ai: ok(AI) });
    expect(s.posts).toEqual([]);
    expect(s.postsFailed).toBe(false);
    expect(s.showEmptyView).toBe(true);
    expect(s.errorTitle).toBeNull();
  });

  it('AI 시황만 실패하면 목록은 그대로 그리고 사유 상자를 내지 않는다 (부가 정보)', () => {
    const s = communityLoadState<Post, Ai>({ posts: ok(LIST), ai: fail() });
    expect(s.posts).toEqual(LIST.posts);
    expect(s.ai).toBeNull();
    expect(s.aiFailed).toBe(true);
    expect(s.errorTitle).toBeNull();
  });

  it('둘 다 실패하면 목록 사유만 낸다 — AI 시황을 받았다고 말하지 않는다', () => {
    const s = communityLoadState<Post, Ai>({ posts: fail(), ai: fail() });
    expect(s.posts).toBeNull();
    expect(s.ai).toBeNull();
    expect(s.postsFailed).toBe(true);
    expect(s.aiFailed).toBe(true);
    expect(s.errorDesc).not.toContain('AI 시황은 정상적으로 받아');
  });

  it('서버가 posts 를 빼먹고 200 을 주면 빈 배열로 본다 — 못 물어봄이 아니다', () => {
    const s = communityLoadState<Post, Ai>({ posts: ok(null), ai: ok(AI) });
    expect(s.posts).toEqual([]);
    expect(s.postsFailed).toBe(false);
    expect(s.showEmptyView).toBe(true);
  });

  it('사유를 못 읽으면 지어내지 않고 「알 수 없는 오류」 라고 적는다', () => {
    const s = communityLoadState<Post, Ai>({ posts: fail({ weird: true }), ai: ok(AI) });
    expect(s.errorDesc).toContain('알 수 없는 오류');
  });

  it('settle 은 실패를 값으로 바꾼다', async () => {
    const good = await settle(Promise.resolve(1));
    expect(good).toEqual({ data: 1, err: null });
    const bad = await settle(Promise.reject(new Error('x')));
    expect(bad.data).toBeNull();
    expect((bad.err as Error).message).toBe('x');
  });
});

// ── 조각 ㉠³ — 사유가 영어로 나가던 것 ────────────────────────────────
// `api/client.ts` 는 `API Error: <상태코드> — <사유>` 로 던지고, 서버까지 못 가면
// React Native 가 `Network request failed` 를 던진다. 그 값이 화면 문장 안에
// 괄호로 그대로 박혀 나갔다. 이제 `lib/apiErrorText` 를 거친다.
describe('communityLoadState — 사유를 고객이 읽을 말로 (조각 ㉠³)', () => {
  it('서버에 닿지도 못한 실패를 영어로 싣지 않는다', () => {
    const s = communityLoadState<Post, Ai>({
      posts: fail(new Error('Network request failed')),
      ai: ok(AI),
    });
    expect(s.errorDesc).toContain('서버에 연결하지 못했습니다');
    expect(s.errorDesc).not.toContain('Network request failed');
  });

  it('서버가 준 사유는 접두사만 걷어내고 그대로 싣는다', () => {
    const s = communityLoadState<Post, Ai>({
      posts: fail(new Error('API Error: 403 — 차단된 사용자입니다')),
      ai: ok(AI),
    });
    expect(s.errorDesc).toContain('차단된 사용자입니다');
    expect(s.errorDesc).not.toContain('API Error');
  });
});
