import { describe, it, expect } from 'vitest';
import {
  communityDetailLoadState,
  communityDetailRefreshBanner,
  DETAIL_REFRESHING_BADGE,
  DETAIL_REFRESHING_NOTE,
  settle,
  type Settled,
} from './communityDetailLoadState';

type Detail = { id: number; title: string; comments: { id: number }[] };

const POST: Detail = { id: 7, title: '삼성전자 어떻게 보시나요', comments: [{ id: 1 }] };
const NEWER: Detail = { ...POST, comments: [{ id: 1 }, { id: 2 }] };

const ok = <T,>(data: T): Settled<T> => ({ data, err: null });
const fail = <T,>(err: unknown = new Error('500')): Settled<T> => ({ data: null, err });

describe('communityDetailLoadState', () => {
  it('성공하면 글을 그대로 주고 사유를 내지 않는다', () => {
    const s = communityDetailLoadState<Detail>({ result: ok(POST), current: null });
    expect(s.post).toEqual(POST);
    expect(s.blocked).toBe(false);
    expect(s.staleNotice).toBe(false);
    expect(s.errorTitle).toBeNull();
    expect(s.errorDesc).toBeNull();
  });

  it('★첫 조회가 실패하면 스피너가 아니라 사유를 낸다★ (이 조각이 고친 것)', () => {
    const s = communityDetailLoadState<Detail>({ result: fail(new Error('타임아웃')), current: null });
    expect(s.post).toBeNull();
    // 예전에는 여기서 화면이 `if (loading || !post)` 로 ActivityIndicator 를 다시 그렸다
    expect(s.blocked).toBe(true);
    expect(s.errorTitle).toContain('불러오지 못했습니다');
    expect(s.errorDesc).toContain('불러오는 중이 아닙니다');
    expect(s.errorDesc).toContain('타임아웃'); // 서버가 준 사유를 그대로 쓴다
  });

  // ★원인을 단정하지 않는다★ (2026-09-20, 조각 ᵈʳᵛ-h³)
  // 바로 아래 «낡은 내용» 갈래는 처음부터 사유만 싣고 원인을 안 골랐다 —
  // 첫 조회 실패 갈래만 「네트워크·서버 상태를 확인한 뒤」 라고 단정하고 있었다.
  it('★사유를 아는 회에 원인(네트워크·서버)을 고르지 않는다★', () => {
    const s = communityDetailLoadState<Detail>({
      result: fail(new Error('API Error: 500 — 알 수 없는 오류')),
      current: null,
    });
    expect(s.errorDesc).not.toContain('네트워크·서버 상태를 확인');
    // 할 일은 그대로 말한다 — 읽기 전용 조회라 다시 눌러도 중복이 없다.
    expect(s.errorDesc).toContain('다시 시도해 주세요.');
  });

  it('★재조회가 실패해도 읽던 글은 지우지 않는다★', () => {
    const s = communityDetailLoadState<Detail>({ result: fail(), current: POST });
    expect(s.post).toEqual(POST);
    expect(s.blocked).toBe(false);
    expect(s.staleNotice).toBe(true);
    expect(s.errorTitle).toContain('갱신하지 못했습니다');
    expect(s.errorDesc).toContain('마지막으로 받아 온 것');
  });

  it('재조회가 성공하면 새 내용으로 바뀌고 띠가 사라진다', () => {
    const s = communityDetailLoadState<Detail>({ result: ok(NEWER), current: POST });
    expect(s.post).toEqual(NEWER);
    expect(s.post?.comments).toHaveLength(2);
    expect(s.staleNotice).toBe(false);
    expect(s.errorTitle).toBeNull();
  });

  it('200 인데 본문이 없고 손에 든 글도 없으면 스피너 대신 사유를 낸다', () => {
    const s = communityDetailLoadState<Detail>({ result: ok(null), current: null });
    expect(s.post).toBeNull();
    expect(s.blocked).toBe(true);
    expect(s.errorDesc).toContain('이미 지워진 글일 수 있습니다');
  });

  it('200 인데 본문이 없으면 손에 든 글을 빈 화면으로 덮지 않는다', () => {
    const s = communityDetailLoadState<Detail>({ result: ok(null), current: POST });
    expect(s.post).toEqual(POST);
    expect(s.blocked).toBe(false);
    expect(s.errorTitle).toBeNull();
  });

  it('사유 문자열이 없어도 지어내지 않고 알 수 없다고 말한다', () => {
    const s = communityDetailLoadState<Detail>({ result: fail({}), current: null });
    expect(s.errorDesc).toContain('알 수 없는 오류');
  });

  it('settle 은 실패를 값으로 바꾼다 — 던지지 않는다', async () => {
    const bad = await settle(Promise.reject(new Error('끊김')));
    expect(bad.data).toBeNull();
    expect((bad.err as Error).message).toBe('끊김');
    const good = await settle(Promise.resolve(POST));
    expect(good.data).toEqual(POST);
    expect(good.err).toBeNull();
  });
});

// ── 조각 ㉠³ — 사유가 영어로 나가던 것 ────────────────────────────────
// `api/client.ts` 는 `API Error: <상태코드> — <사유>` 로 던지고, 서버까지 못 가면
// React Native 가 `Network request failed` 를 던진다. 그 값이 화면 문장 안에
// 괄호로 그대로 박혀 나갔다. 이제 `lib/apiErrorText` 를 거친다.
describe('communityDetailLoadState — 사유를 고객이 읽을 말로 (조각 ㉠³)', () => {
  it('서버에 닿지도 못한 실패를 영어로 싣지 않는다', () => {
    const s = communityDetailLoadState<Detail>({ result: fail(new Error('Network request failed')), current: null });
    expect(s.errorDesc).toContain('서버에 연결하지 못했습니다');
    expect(s.errorDesc).not.toContain('Network request failed');
  });

  it('서버가 준 사유는 접두사만 걷어낸다', () => {
    const s = communityDetailLoadState<Detail>({ result: fail(new Error('API Error: 404 — 글을 찾을 수 없습니다')), current: null });
    expect(s.errorDesc).toContain('글을 찾을 수 없습니다');
    expect(s.errorDesc).not.toContain('API Error');
  });
});

/**
 * 「다시 시도」를 누른 동안 (조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᶜᵈˡᵐ · PC `34e2a22b5` 의 폰 쌍둥이).
 * 읽던 글을 뺏지 않는다 — 스피너가 아니라 띠 하나로 말한다.
 */
describe('communityDetailRefreshBanner', () => {
  it('손에 든 글이 있는 회에 띠를 세운다 — 본문을 치우지 않는다', () => {
    expect(communityDetailRefreshBanner({ pending: true, hasPost: true, failed: false })).toEqual({
      badge: DETAIL_REFRESHING_BADGE,
      note: DETAIL_REFRESHING_NOTE,
    });
  });

  it('첫 조회(손에 든 글이 없다)는 종전 그대로 스피너다 — 띠를 세우지 않는다', () => {
    expect(communityDetailRefreshBanner({ pending: true, hasPost: false, failed: false })).toBeNull();
  });

  it('사유 띠가 서 있으면 그것이 먼저다 — 사유가 사라졌다 나타나지 않는다', () => {
    expect(communityDetailRefreshBanner({ pending: true, hasPost: true, failed: true })).toBeNull();
  });

  it('조용한 재조회(포커스·실시간)는 조용한 채로 둔다', () => {
    expect(communityDetailRefreshBanner({ pending: false, hasPost: true, failed: false })).toBeNull();
  });

  it('PC 와 글자가 같다 — 두 기기가 같은 본문을 다르게 부르지 않는다', () => {
    expect(DETAIL_REFRESHING_BADGE).toBe('갱신 중');
    expect(DETAIL_REFRESHING_NOTE).toBe('다시 불러오는 중입니다 — 아래는 마지막으로 받은 내용입니다.');
  });
});
