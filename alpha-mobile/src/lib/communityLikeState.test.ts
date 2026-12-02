import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { communityLikeState, settle, type LikeReply, type Settled } from './communityLikeState';

const ok = (data: LikeReply): Settled<LikeReply> => ({ data, err: null });
const fail = (err: unknown = new Error('500')): Settled<LikeReply> => ({ data: null, err });

describe('communityLikeState', () => {
  it('성공하면 서버가 준 새 좋아요 수를 그대로 준다', () => {
    const s = communityLikeState({ result: ok({ ok: true, like_count: 13 }) });
    expect(s.likeCount).toBe(13);
    expect(s.failed).toBe(false);
    expect(s.errorTitle).toBeNull();
    expect(s.errorDesc).toBeNull();
  });

  it('★실패가 조용히 사라지지 않는다★ 사유를 낸다 (이 조각이 고친 것)', () => {
    // 예전에는 화면이 `catch {}` 라 여기서 **아무 일도 일어나지 않았다**
    const s = communityLikeState({ result: fail(new Error('네트워크 연결 실패')) });
    expect(s.failed).toBe(true);
    expect(s.likeCount).toBeNull(); // ★지어내지 않는다★ '이전 값 +1' 로 메우면 성공 위장이다
    expect(s.errorTitle).toContain('반영하지 못했습니다');
    expect(s.errorDesc).toContain('네트워크 연결 실패'); // 서버가 준 사유를 그대로 쓴다
  });

  it('서버가 준 사유가 없으면 지어내지 않고 모른다고 말한다', () => {
    const s = communityLikeState({ result: fail({}) });
    expect(s.failed).toBe(true);
    expect(s.errorDesc).toContain('알 수 없는 오류');
  });

  it('★2xx 를 받았어도 ok 를 못 박지 않았으면 성공으로 치지 않는다★ (§178)', () => {
    const s = communityLikeState({ result: ok({ like_count: 13 }) });
    expect(s.failed).toBe(true);
    expect(s.likeCount).toBeNull();
    expect(s.errorTitle).toContain('확인되지 않았습니다');
  });

  it('ok=false 도 성공이 아니다', () => {
    const s = communityLikeState({ result: ok({ ok: false, like_count: 13 }) });
    expect(s.failed).toBe(true);
    expect(s.likeCount).toBeNull();
  });

  it('본문이 아예 없으면 확인되지 않은 것으로 본다', () => {
    const s = communityLikeState({ result: ok(null) });
    expect(s.failed).toBe(true);
    expect(s.likeCount).toBeNull();
  });

  it('ok 는 맞는데 숫자가 없으면 실패는 아니되 숫자는 모른다', () => {
    const s = communityLikeState({ result: ok({ ok: true }) });
    expect(s.failed).toBe(false);
    expect(s.likeCount).toBeNull(); // 재조회가 가져오는 값을 쓴다
    expect(s.errorTitle).toBeNull();
  });

  it('숫자가 숫자가 아니면(NaN) 반영은 인정하되 숫자는 모른다', () => {
    const s = communityLikeState({ result: ok({ ok: true, like_count: Number.NaN }) });
    expect(s.failed).toBe(false);
    expect(s.likeCount).toBeNull();
  });

  it('좋아요 0 건도 값이다 — falsy 라고 버리지 않는다', () => {
    const s = communityLikeState({ result: ok({ ok: true, like_count: 0 }) });
    expect(s.failed).toBe(false);
    expect(s.likeCount).toBe(0);
  });

  it('settle 은 던진 것을 값으로 담는다 (화면이 try/catch 를 안 쓰게)', async () => {
    const r = await settle<LikeReply>(Promise.reject(new Error('401')));
    expect(communityLikeState({ result: r }).errorDesc).toContain('401');
  });
});

// ── 조각 ㉠³ — 사유가 영어로 나가던 것 ────────────────────────────────
// `api/client.ts` 는 `API Error: <상태코드> — <사유>` 로 던지고, 서버까지 못 가면
// React Native 가 `Network request failed` 를 던진다. 그 값이 화면 문장 안에
// 괄호로 그대로 박혀 나갔다. 이제 `lib/apiErrorText` 를 거친다.
describe('communityLikeState — 사유를 고객이 읽을 말로 (조각 ㉠³)', () => {
  it('서버에 닿지도 못한 실패를 영어로 싣지 않는다', () => {
    const s = communityLikeState({ result: fail(new Error('Network request failed')) });
    expect(s.errorDesc).toContain('서버에 연결하지 못했습니다');
    expect(s.errorDesc).not.toContain('Network request failed');
  });

  it('서버가 준 사유는 접두사만 걷어낸다', () => {
    const s = communityLikeState({ result: fail(new Error('API Error: 404 — 글을 찾을 수 없습니다')) });
    expect(s.errorDesc).toContain('글을 찾을 수 없습니다');
    expect(s.errorDesc).not.toContain('API Error');
  });
});

// ── 조각 ㋓⁸ᵐᵒᵇ — 반영됐는지 «모르는» 회에 [다시 시도] 를 권하던 것 ──────────
// 백엔드의 좋아요는 토글이 아니라 **누를 때마다 +1**(`community.py:308`)이다.
// 그런데 이 화면의 오류 카드에는 [다시 시도] 버튼이 붙어 있고, 판정은 `failed`
// 하나만 줬다 — 서버의 답을 못 받은 회(요청이 이미 닿아 +1 된 뒤일 수 있다)에도
// 그 버튼이 그대로 섰다. PC 짝은 `39e47337b` 에서 같은 칸(`retry`)으로 고쳤다.
describe('communityLikeState — 다시 눌러도 되는 회인가 (조각 ㋓⁸ᵐᵒᵇ)', () => {
  it('★닿지 못한 회에는 다시 시도를 권하지 않는다★ (중복 증가의 방아쇠)', () => {
    const s = communityLikeState({ result: fail(new Error('Network request failed')) });
    expect(s.failed).toBe(true);
    expect(s.retry).toBe(false);
    expect(s.errorTitle).toContain('확인하지 못했습니다');
    // 「반영되지 않았다」고 단정하지 않는다 — 닿았을 수도 있다 (§178)
    expect(s.errorDesc).not.toContain('아직 이 좋아요가 빠진 값입니다');
    expect(s.errorDesc).toContain('두 번 반영될 수 있습니다');
  });

  it('★타임아웃도 같은 회다★ 기다리다 끊긴 것은 「안 됐다」가 아니다', () => {
    const s = communityLikeState({
      result: fail(new Error('서버가 응답하지 않습니다 (35초 대기). 서버가 절전에서 깨어나는 중일 수 있습니다 — 잠시 후 다시 시도해 주세요.')),
    });
    expect(s.retry).toBe(false);
    // 관측 사실(몇 초를 기다렸는지)은 그대로 싣는다
    expect(s.errorDesc).toContain('35초 대기');
  });

  it('★같은 카드가 반대되는 두 말을 하지 않는다★ 사유 끝의 「잠시 후 다시 시도」는 뗀다', () => {
    const s = communityLikeState({ result: fail(new Error('Network request failed')) });
    expect(s.errorDesc).toContain('서버에 연결하지 못했습니다');
    expect(s.errorDesc).not.toContain('잠시 후 다시 시도해 주세요');
  });

  it('서버가 사유를 준 실패는 종전 그대로 — 다시 시도를 권한다', () => {
    const s = communityLikeState({ result: fail(new Error('API Error: 500 — 서버 내부 오류')) });
    expect(s.failed).toBe(true);
    expect(s.retry).toBe(true);
    expect(s.errorTitle).toContain('반영하지 못했습니다');
    expect(s.errorDesc).toContain('아직 이 좋아요가 빠진 값입니다');
  });

  it('2xx 인데 ok 를 못 박지 않은 회도 다시 시도를 권하지 않는다 (제 본문과 반대되므로)', () => {
    const s = communityLikeState({ result: ok({ like_count: 13 }) });
    expect(s.failed).toBe(true);
    expect(s.retry).toBe(false);
    expect(s.errorDesc).toContain('두 번 반영될 수 있습니다');
  });

  it('성공한 회는 retry 가 꺼져 있다', () => {
    expect(communityLikeState({ result: ok({ ok: true, like_count: 3 }) }).retry).toBe(false);
    expect(communityLikeState({ result: ok({ ok: true }) }).retry).toBe(false);
  });

  it('★화면이 그 칸으로 가른다★ [다시 시도] 를 `failed` 로 그리면 이 시험이 깨진다', () => {
    // 소스 대조 — 부르는 자리까지 이어 둔다(이 저장소에 RN 렌더 시험이 0건이다)
    const src = readFileSync(join(__dirname, '..', '..', 'app', 'community-detail.tsx'), 'utf-8');
    expect(src).toContain('retry: s.retry');
    expect(src).toMatch(/likeError\.retry \?/);
  });
});
