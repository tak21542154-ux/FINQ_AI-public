import { describe, it, expect } from 'vitest';
import { communityDeleteView, deleteReason } from './communityDeleteState';

describe('communityDeleteView — 폰 커뮤니티 내 글 삭제 (§178)', () => {
  it('서버가 ok 를 못 박았을 때만 삭제됐다고 말한다', () => {
    const v = communityDeleteView(null, { ok: true });
    expect(v.deleted).toBe(true);
    expect(v.failed).toBe(false);
    expect(v.forgetMine).toBe(true);
    expect(v.goBack).toBe(true);
    expect(v.title).toBe('글을 삭제했습니다');
  });

  it('요청이 던지면 글이 남아 있다고 말하고, 사유를 그대로 싣는다', () => {
    const v = communityDeleteView(new Error('본인 글만 삭제할 수 있습니다.'), null);
    expect(v.deleted).toBe(false);
    expect(v.failed).toBe(true);
    expect(v.goBack).toBe(false);
    expect(v.desc).toContain('본인 글만 삭제할 수 있습니다.');
    expect(v.desc).toContain('그대로 남아');
  });

  // ★이 조각의 핵심★ 확인 못 한 채 '내 글' 표식을 지우면 삭제 버튼을 영영 잃는다.
  it.each([
    ['ok 가 false', { ok: false }],
    ['ok 가 없다', {} as { ok?: boolean }],
    ['본문이 null', null],
    ['본문이 undefined', undefined],
    ['ok 가 문자열 "true"', { ok: 'true' } as unknown as { ok?: boolean }],
  ])('%s 이면 삭제됐다고 말하지 않고 표식도 지우지 않는다', (_label, data) => {
    const v = communityDeleteView(null, data as { ok?: boolean } | null | undefined);
    expect(v.deleted).toBe(false);
    expect(v.failed).toBe(true);
    expect(v.forgetMine).toBe(false);
    expect(v.goBack).toBe(false);
  });

  it('던진 갈래에서도 표식을 지우지 않는다', () => {
    for (const err of [new Error('Network request failed'), 'timeout', 404]) {
      expect(communityDeleteView(err, null).forgetMine).toBe(false);
    }
  });

  it('사유가 없으면 지어내지 않는다', () => {
    expect(deleteReason(new Error(''))).toBe('알 수 없는 오류');
    expect(deleteReason(null)).toBe('알 수 없는 오류');
    expect(deleteReason('403 Forbidden')).toBe('403 Forbidden');
  });
});

// ── 조각 ㉠³ — 사유가 영어로 나가던 것 ────────────────────────────────
// `api/client.ts` 는 `API Error: <상태코드> — <사유>` 로 던지고, 서버까지 못 가면
// React Native 가 `Network request failed` 를 던진다. 그 값이 화면 문장 안에
// 괄호로 그대로 박혀 나갔다. 이제 `lib/apiErrorText` 를 거친다.
describe('deleteReason — 사유를 고객이 읽을 말로 (조각 ㉠³)', () => {
  it('서버에 닿지도 못한 실패를 영어로 싣지 않는다', () => {
    expect(deleteReason(new Error('Network request failed'))).toContain('서버에 연결하지 못했습니다');
    expect(communityDeleteView(new Error('Network request failed'), null).desc).not.toContain('Network request failed');
  });

  it('서버가 준 사유는 접두사만 걷어낸다', () => {
    expect(deleteReason(new Error('API Error: 403 — 본인 글만 삭제할 수 있습니다.'))).toBe('본인 글만 삭제할 수 있습니다.');
  });

  it('★사유를 지어내지 않는다★ Error 도 문자열도 아니면 예전과 같은 자리표시자다', () => {
    expect(deleteReason(404)).toBe('알 수 없는 오류');
    expect(deleteReason(null)).toBe('알 수 없는 오류');
  });
});

// 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᶜᵈ — 「닿지 못했다/답을 못 받았다」는 «실패» 가 아니라 «모름» 이다 (2026-09-25).
describe('communityDeleteView — 서버가 받았는지 모르는 회에 「그대로 남아 있다」고 못 박지 않는다', () => {
  const TIMEOUT_THROWN =
    '서버가 20초 안에 응답하지 않았습니다. 요청이 처리됐을 수도 있으니 다시 시도하기 전에 결과를 먼저 확인해 주세요.';

  it('★타임아웃 회가 스스로와 부딪히지 않는다★ DELETE 는 재전송 대상이 아니라 이 문장이 온다', () => {
    const v = communityDeleteView(new Error(TIMEOUT_THROWN), null);
    expect(v.deleted).toBe(false);
    expect(v.failed).toBe(true);
    expect(v.title).toBe('삭제됐는지 확인하지 못했습니다');
    expect(v.desc).not.toContain('글은 그대로 남아 있습니다');
    expect(v.desc).toContain('요청이 처리됐을 수도 있으니');
    expect(v.desc).toContain('목록을 새로고침해 확인하고');
  });

  it('닿지 못한 회도 같은 갈래다 — 「잠시 후 다시 시도」를 앞세우지 않는다(확인이 먼저)', () => {
    const v = communityDeleteView(new Error('Network request failed'), null);
    expect(v.title).toBe('삭제됐는지 확인하지 못했습니다');
    expect(v.desc).not.toContain('글은 그대로 남아 있습니다');
    expect(v.desc).toContain('서버에 연결하지 못했습니다');
    expect(v.desc).not.toContain('잠시 후 다시 시도해 주세요');
  });

  it('★모르는 회에도 표식을 지우지 않고 목록으로 튕기지 않는다★', () => {
    for (const m of ['Network request failed', TIMEOUT_THROWN]) {
      const v = communityDeleteView(new Error(m), null);
      expect(v.forgetMine).toBe(false);
      expect(v.goBack).toBe(false);
    }
  });

  it('★서버가 답을 준 회는 한 글자도 안 바뀐다(§178)★', () => {
    const v = communityDeleteView(new Error('본인 글만 삭제할 수 있습니다.'), null);
    expect(v.title).toBe('글을 삭제하지 못했습니다');
    expect(v.desc).toBe('본인 글만 삭제할 수 있습니다. — 글은 그대로 남아 있습니다. 다시 시도해 주세요.');
  });

  it('백엔드가 사유로 준 「응답하지 않았습니다」를 «모름» 으로 삼키지 않는다', () => {
    const v = communityDeleteView(new Error('거래소가 제한 시간 안에 응답하지 않았습니다'), null);
    expect(v.title).toBe('글을 삭제하지 못했습니다');
  });
});
